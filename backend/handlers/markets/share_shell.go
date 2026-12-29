package marketshandlers

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"html/template"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"sync"

	"socialpredict/handlers"
	dmarkets "socialpredict/internal/domain/markets"
	"socialpredict/logger"

	"github.com/gorilla/mux"
)

type shareMetadataService interface {
	GetShareMetadata(ctx context.Context, marketID int64, config dmarkets.ShareMetadataConfig) (*dmarkets.ShareMetadata, error)
}

type ShareMetadataConfigProvider func(ctx context.Context, fallback dmarkets.ShareMetadataConfig) dmarkets.ShareMetadataConfig

type shareShellData struct {
	Title        string
	Description  string
	CanonicalURL string
	ImageURL     string
	ImageAlt     string
	TwitterCard  string
	SiteName     string
	PublicStatus string
	MarketID     int64
}

// shareMetadataTemplate renders the market's metadata tags. They are injected into the
// frontend's own index.html, so the page loads the real (hashed) app assets.
var shareMetadataTemplate = template.Must(template.New("market-share-metadata").Parse(`
  <title>{{ .Title }}</title>
  <meta name="description" content="{{ .Description }}" />
  <link rel="canonical" href="{{ .CanonicalURL }}" />
  <meta property="og:title" content="{{ .Title }}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="{{ .CanonicalURL }}" />
  <meta property="og:description" content="{{ .Description }}" />
  {{- if .ImageURL }}
  <meta property="og:image" content="{{ .ImageURL }}" />
  <meta property="og:image:alt" content="{{ .ImageAlt }}" />
  {{- end }}
  <meta property="og:site_name" content="{{ .SiteName }}" />
  <meta name="twitter:card" content="{{ .TwitterCard }}" />
  <meta name="twitter:title" content="{{ .Title }}" />
  <meta name="twitter:description" content="{{ .Description }}" />
  {{- if .ImageURL }}
  <meta name="twitter:image" content="{{ .ImageURL }}" />
  <meta name="twitter:image:alt" content="{{ .ImageAlt }}" />
  {{- end }}
  <meta name="socialpredict:market_id" content="{{ .MarketID }}" />
  <meta name="socialpredict:public_status" content="{{ .PublicStatus }}" />
`))

// FrontendIndex returns the frontend's current index.html.
type FrontendIndex func(ctx context.Context) (string, error)

const maxIndexBytes = 1 << 20

// NewFrontendIndex fetches index.html from the frontend server on every request, so the
// shell always points at the asset files of the frontend that is deployed right now.
// The last good copy covers a failed fetch.
func NewFrontendIndex(url string, client *http.Client) FrontendIndex {
	var mu sync.Mutex
	var lastGood string
	return func(ctx context.Context) (string, error) {
		html, err := fetchFrontendIndex(ctx, client, url)
		mu.Lock()
		defer mu.Unlock()
		if err == nil {
			lastGood = html
			return html, nil
		}
		if lastGood != "" {
			logger.LogWarn("MarketShareShell", "FrontendIndex", "serving last good index.html: "+err.Error())
			return lastGood, nil
		}
		return "", err
	}
}

func fetchFrontendIndex(ctx context.Context, client *http.Client, url string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "text/html")
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("frontend index: status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxIndexBytes))
	if err != nil {
		return "", err
	}
	if !headClose.Match(body) {
		return "", errors.New("frontend index: no </head> found")
	}
	return string(body), nil
}

var (
	titleTag       = regexp.MustCompile(`(?is)<title>.*?</title>`)
	descriptionTag = regexp.MustCompile(`(?is)<meta\s+name=["']description["'][^>]*>`)
	shareTag       = regexp.MustCompile(`(?is)\s*<meta\s+(?:property=["']og:|name=["']twitter:)[^>]*>`)
	headClose      = regexp.MustCompile(`(?i)</head>`)
)

// injectShareMetadata swaps the index's generic title, description and share tags for the market's
// tags, added at the end of <head>.
func injectShareMetadata(index, metadata string) string {
	index = titleTag.ReplaceAllString(index, "")
	index = descriptionTag.ReplaceAllString(index, "")
	index = shareTag.ReplaceAllString(index, "")
	loc := headClose.FindStringIndex(index)
	if loc == nil {
		return index
	}
	return index[:loc[0]] + metadata + index[loc[0]:]
}

// MarketShareShellHandler serves public market URLs: the frontend app, with the market's
// Open Graph metadata in <head> for link previews.
func MarketShareShellHandler(svc shareMetadataService, index FrontendIndex, config dmarkets.ShareMetadataConfig, providers ...ShareMetadataConfigProvider) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		vars := mux.Vars(r)
		id, err := strconv.ParseInt(vars["id"], 10, 64)
		if err != nil || id <= 0 {
			writeInvalidRequest(w)
			return
		}

		html, err := index(r.Context())
		if err != nil {
			logger.LogError("MarketShareShell", "FrontendIndex", err)
			_ = handlers.WriteFailure(w, http.StatusServiceUnavailable, handlers.ReasonInternalError)
			return
		}

		resolvedConfig := config
		for _, provider := range providers {
			if provider != nil {
				resolvedConfig = provider(r.Context(), resolvedConfig)
			}
		}

		// The page must always boot the app: no metadata just means no link preview.
		status := http.StatusOK
		metadata, err := svc.GetShareMetadata(r.Context(), id, resolvedConfig)
		if err == nil {
			var tags bytes.Buffer
			err = shareMetadataTemplate.Execute(&tags, shareShellData{
				Title:        metadata.Title,
				Description:  metadata.Description,
				CanonicalURL: metadata.CanonicalURL,
				ImageURL:     metadata.ImageURL,
				ImageAlt:     metadata.ImageAlt,
				TwitterCard:  twitterCardForImage(metadata.ImageURL),
				SiteName:     metadata.SiteName,
				PublicStatus: metadata.PublicStatus,
				MarketID:     metadata.MarketID,
			})
			if err == nil {
				html = injectShareMetadata(html, tags.String())
			}
		}
		if errors.Is(err, dmarkets.ErrMarketNotFound) {
			status = http.StatusNotFound // the app shows its own not-found view
		} else if err != nil {
			logger.LogError("MarketShareShell", "Metadata", err)
		}

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		// Like index.html itself: after a deploy the asset names change, so never reuse a stale copy.
		w.Header().Set("Cache-Control", "no-cache")
		w.WriteHeader(status)
		_, _ = io.WriteString(w, html)
	}
}

func twitterCardForImage(imageURL string) string {
	if imageURL == "" {
		return "summary"
	}
	return "summary_large_image"
}
