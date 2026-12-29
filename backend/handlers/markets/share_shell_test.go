package marketshandlers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"socialpredict/handlers"
	dmarkets "socialpredict/internal/domain/markets"

	"github.com/gorilla/mux"
)

type shareMetadataServiceStub struct {
	metadata *dmarkets.ShareMetadata
	err      error
}

func (s shareMetadataServiceStub) GetShareMetadata(context.Context, int64, dmarkets.ShareMetadataConfig) (*dmarkets.ShareMetadata, error) {
	return s.metadata, s.err
}

// builtIndex is shaped like Vite's production index.html: hashed asset names that change every build.
const builtIndex = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="description" content="Generic site description." />
  <script src="/theme-init.js"></script>
  <title>Casino Transmediale</title>
  <meta property="og:title" content="Generic share title" />
  <meta property="og:image" content="https://kconfs.com/og/generic-banner.png" />
  <meta name="twitter:card" content="generic_card" />
  <script type="module" crossorigin src="/assets/index-D0lEMGbz.js"></script>
  <link rel="modulepreload" crossorigin href="/assets/react-nL95S5rB.js">
  <link rel="stylesheet" crossorigin href="/assets/index-BIcxrw-_.css">
</head>
<body><div id="root"></div></body>
</html>`

func staticIndex(html string) FrontendIndex {
	return func(context.Context) (string, error) { return html, nil }
}

func TestMarketShareShellHandlerEmitsOpenGraphHTML(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/markets/42", nil)
	req = mux.SetURLVars(req, map[string]string{"id": "42"})
	rec := httptest.NewRecorder()

	MarketShareShellHandler(shareMetadataServiceStub{
		metadata: &dmarkets.ShareMetadata{
			MarketID:     42,
			Title:        `Will "quoted" markets share? | SocialPredict`,
			Description:  "A safe public description.",
			CanonicalURL: "https://kconfs.com/markets/42",
			ImageURL:     "https://kconfs.com/logo512.png",
			ImageAlt:     "Market share preview",
			PublicStatus: dmarkets.MarketStatusActive,
			SiteName:     "SocialPredict",
		},
	}, staticIndex(builtIndex), dmarkets.ShareMetadataConfig{}).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s", rec.Code, rec.Body.String())
	}
	if contentType := rec.Header().Get("Content-Type"); !strings.HasPrefix(contentType, "text/html") {
		t.Fatalf("Content-Type = %q", contentType)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`<meta property="og:title" content="Will &#34;quoted&#34; markets share? | SocialPredict" />`,
		`<meta property="og:url" content="https://kconfs.com/markets/42" />`,
		`<meta property="og:image" content="https://kconfs.com/logo512.png" />`,
		`<meta property="og:image:alt" content="Market share preview" />`,
		// The real app assets, exactly as the frontend build references them.
		`<script type="module" crossorigin src="/assets/index-D0lEMGbz.js"></script>`,
		`<link rel="stylesheet" crossorigin href="/assets/index-BIcxrw-_.css">`,
		`<script src="/theme-init.js"></script>`,
		`<title>Will &#34;quoted&#34; markets share? | SocialPredict</title>`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("share shell missing %q in body:\n%s", want, body)
		}
	}
	for _, unwanted := range []string{"<title>Casino Transmediale</title>", "Generic site description.", "Generic share title", "generic-banner.png", "generic_card"} {
		if strings.Contains(body, unwanted) {
			t.Fatalf("generic %q should be replaced by the market's metadata:\n%s", unwanted, body)
		}
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-cache" {
		t.Fatalf("Cache-Control = %q; a cached shell would point at old asset names after a deploy", cc)
	}
}

func TestMarketShareShellHandlerOmitsImageMetadataWhenDisabled(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/markets/42", nil)
	req = mux.SetURLVars(req, map[string]string{"id": "42"})
	rec := httptest.NewRecorder()

	MarketShareShellHandler(shareMetadataServiceStub{
		metadata: &dmarkets.ShareMetadata{
			MarketID:     42,
			Title:        "Market without image | SocialPredict",
			Description:  "A safe public description.",
			CanonicalURL: "https://kconfs.com/markets/42",
			PublicStatus: dmarkets.MarketStatusActive,
			SiteName:     "SocialPredict",
		},
	}, staticIndex(builtIndex), dmarkets.ShareMetadataConfig{}).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, unwanted := range []string{`property="og:image"`, `name="twitter:image"`} {
		if strings.Contains(body, unwanted) {
			t.Fatalf("share shell unexpectedly emitted %q in body:\n%s", unwanted, body)
		}
	}
	if !strings.Contains(body, `<meta name="twitter:card" content="summary" />`) {
		t.Fatalf("expected summary twitter card when image is disabled:\n%s", body)
	}
}

func TestMarketShareShellHandlerServesPlainAppForNonPublicMarket(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/markets/7", nil)
	req = mux.SetURLVars(req, map[string]string{"id": "7"})
	rec := httptest.NewRecorder()

	MarketShareShellHandler(shareMetadataServiceStub{err: dmarkets.ErrMarketNotFound}, staticIndex(builtIndex), dmarkets.ShareMetadataConfig{}).ServeHTTP(rec, req)

	// Still the app (it shows its own not-found view), without metadata about the market.
	if rec.Code != http.StatusNotFound || rec.Body.String() != builtIndex {
		t.Fatalf("status = %d body=%s", rec.Code, rec.Body.String())
	}
}

func TestMarketShareShellHandlerFailsClearlyWithoutFrontend(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/markets/7", nil)
	req = mux.SetURLVars(req, map[string]string{"id": "7"})
	rec := httptest.NewRecorder()
	down := func(context.Context) (string, error) { return "", errors.New("connection refused") }

	MarketShareShellHandler(shareMetadataServiceStub{}, down, dmarkets.ShareMetadataConfig{}).ServeHTTP(rec, req)

	assertFailureEnvelope(t, rec, http.StatusServiceUnavailable, handlers.ReasonInternalError)
}

func TestFrontendIndexFetchesCurrentCopyAndFallsBackToLastGood(t *testing.T) {
	current, healthy := builtIndex, true
	frontend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !healthy {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		_, _ = w.Write([]byte(current))
	}))
	defer frontend.Close()
	index := NewFrontendIndex(frontend.URL+"/", frontend.Client())

	if got, err := index(context.Background()); err != nil || got != builtIndex {
		t.Fatalf("first fetch: %v %q", err, got)
	}
	// A new deploy changes the asset names; the next request must see them.
	current = strings.ReplaceAll(builtIndex, "D0lEMGbz", "NEWHASH1")
	if got, _ := index(context.Background()); !strings.Contains(got, "index-NEWHASH1.js") {
		t.Fatalf("index was not refetched: %q", got)
	}
	healthy = false
	if got, err := index(context.Background()); err != nil || !strings.Contains(got, "index-NEWHASH1.js") {
		t.Fatalf("should fall back to last good copy: %v %q", err, got)
	}
	if _, err := NewFrontendIndex(frontend.URL+"/", frontend.Client())(context.Background()); err == nil {
		t.Fatal("with no good copy yet, a failed fetch must be an error")
	}
}

func TestMarketShareShellHandlerRejectsBadID(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/markets/nope", nil)
	req = mux.SetURLVars(req, map[string]string{"id": "nope"})
	rec := httptest.NewRecorder()

	MarketShareShellHandler(shareMetadataServiceStub{err: errors.New("should not be called")}, staticIndex(builtIndex), dmarkets.ShareMetadataConfig{}).ServeHTTP(rec, req)

	assertFailureEnvelope(t, rec, http.StatusBadRequest, handlers.ReasonInvalidRequest)
}
