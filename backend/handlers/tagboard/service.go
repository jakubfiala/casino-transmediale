// Package tagboard serves a live board of the markets carrying a market tag.
package tagboard

import (
	"context"
	"errors"
	"time"

	dmarkets "socialpredict/internal/domain/markets"
)

const (
	// The board's sparklines show recent movement, not a market's whole life.
	HistoryPoints = 60

	targetMarket = "market"
	targetGroup  = "group"
	pageSize     = 100
)

type Point struct {
	T int64   `json:"t"` // unix milliseconds
	P float64 `json:"p"`
}

type BoardAnswer struct {
	MarketID    int64   `json:"marketId"`
	Label       string  `json:"label"`
	Probability float64 `json:"probability"`
	History     []Point `json:"history"`
}

// BoardItem is one tagged market or group with its current chances and recent history.
// A single market has one answer (its yes side); a group has one per answer.
type BoardItem struct {
	TargetType       string        `json:"targetType"`
	TargetID         int64         `json:"targetId"`
	Title            string        `json:"title"`
	YesLabel         string        `json:"yesLabel,omitempty"`
	NoLabel          string        `json:"noLabel,omitempty"`
	ClosesAt         time.Time     `json:"closesAt"`
	IsResolved       bool          `json:"isResolved"`
	ResolutionResult string        `json:"resolutionResult,omitempty"`
	Volume           int64         `json:"volume"`
	Traders          int           `json:"traders"`
	Answers          []BoardAnswer `json:"answers"`
}

// Markets is the part of the markets service the board uses.
type Markets interface {
	ListMarketDiscovery(ctx context.Context, filters dmarkets.ListFilters) (*dmarkets.MarketDiscoveryPage, error)
	GetMarketDetails(ctx context.Context, marketID int64) (*dmarkets.MarketOverview, error)
}

type Service struct{ markets Markets }

func NewService(markets Markets) *Service { return &Service{markets: markets} }

// Board returns every public market and group tagged with slug, newest first.
func (s *Service) Board(ctx context.Context, slug string) ([]BoardItem, error) {
	items := []BoardItem{}
	slug = dmarkets.NormalizeMarketTagSlug(slug)
	if slug == "" {
		return items, nil // an empty filter would match every market
	}
	for offset := 0; ; offset += pageSize {
		page, err := s.markets.ListMarketDiscovery(ctx, dmarkets.ListFilters{TagSlug: slug, Limit: pageSize, Offset: offset})
		if err != nil {
			return nil, err
		}
		for _, row := range page.Rows {
			item, err := s.item(ctx, row)
			if errors.Is(err, dmarkets.ErrMarketNotFound) {
				continue // deleted since it was listed
			}
			if err != nil {
				return nil, err
			}
			items = append(items, *item)
		}
		if offset+pageSize >= page.Total {
			return items, nil
		}
	}
}

func (s *Service) item(ctx context.Context, row dmarkets.MarketDiscoveryRow) (*BoardItem, error) {
	if row.Group != nil {
		return s.groupItem(ctx, row.Group)
	}
	details, err := s.markets.GetMarketDetails(ctx, row.Market.ID)
	if err != nil {
		return nil, err
	}
	m := details.Market
	label := m.YesLabel
	if label == "" {
		label = "Yes"
	}
	return &BoardItem{
		TargetType: targetMarket, TargetID: m.ID, Title: m.QuestionTitle, YesLabel: m.YesLabel, NoLabel: m.NoLabel,
		ClosesAt: m.ResolutionDateTime, IsResolved: m.ResolutionResult != "", ResolutionResult: m.ResolutionResult,
		Volume: details.TotalVolume, Traders: details.NumUsers,
		Answers: []BoardAnswer{answer(m.ID, label, details)},
	}, nil
}

func (s *Service) groupItem(ctx context.Context, group *dmarkets.MarketGroup) (*BoardItem, error) {
	item := &BoardItem{
		TargetType: targetGroup, TargetID: group.ID, Title: group.QuestionTitle, ClosesAt: group.ResolutionDateTime,
		IsResolved: group.LifecycleStatus == dmarkets.MarketLifecycleResolved, Answers: []BoardAnswer{},
	}
	for _, m := range group.Members {
		details, err := s.markets.GetMarketDetails(ctx, m.MarketID)
		if errors.Is(err, dmarkets.ErrMarketNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		item.Volume += details.TotalVolume
		item.Traders += details.NumUsers // per answer; someone betting on two answers counts twice
		item.Answers = append(item.Answers, answer(m.MarketID, m.AnswerLabel, details))
	}
	return item, nil
}

func answer(marketID int64, label string, details *dmarkets.MarketOverview) BoardAnswer {
	changes := details.ProbabilityChanges
	if len(changes) > HistoryPoints {
		changes = changes[len(changes)-HistoryPoints:]
	}
	history := make([]Point, len(changes))
	for i, c := range changes {
		history[i] = Point{T: c.Timestamp.UnixMilli(), P: c.Probability}
	}
	return BoardAnswer{MarketID: marketID, Label: label, Probability: details.LastProbability, History: history}
}
