package tagboard

import (
	"context"
	"testing"
	"time"

	dmarkets "socialpredict/internal/domain/markets"
)

type fakeMarkets struct {
	rows    []dmarkets.MarketDiscoveryRow
	deleted int64
}

func (f fakeMarkets) ListMarketDiscovery(_ context.Context, filters dmarkets.ListFilters) (*dmarkets.MarketDiscoveryPage, error) {
	if filters.TagSlug != "stage" {
		return &dmarkets.MarketDiscoveryPage{}, nil
	}
	end := min(filters.Offset+filters.Limit, len(f.rows))
	return &dmarkets.MarketDiscoveryPage{Rows: f.rows[filters.Offset:end], Total: len(f.rows)}, nil
}

func (f fakeMarkets) GetMarketDetails(_ context.Context, id int64) (*dmarkets.MarketOverview, error) {
	if id == f.deleted {
		return nil, dmarkets.ErrMarketNotFound
	}
	changes := make([]dmarkets.ProbabilityPoint, 100)
	for i := range changes {
		changes[i] = dmarkets.ProbabilityPoint{Probability: 0.7, Timestamp: time.Unix(int64(i), 0)}
	}
	return &dmarkets.MarketOverview{Market: &dmarkets.Market{ID: id}, LastProbability: 0.7, TotalVolume: 5, ProbabilityChanges: changes}, nil
}

func TestBoard(t *testing.T) {
	rows := []dmarkets.MarketDiscoveryRow{{
		Market: &dmarkets.Market{ID: 1001},
		Group: &dmarkets.MarketGroup{ID: 9, Members: []dmarkets.MarketGroupMember{
			{MarketID: 1001, AnswerLabel: "A"}, {MarketID: 1002, AnswerLabel: "B"},
		}},
	}}
	for id := int64(1); id <= 120; id++ { // more than one page
		rows = append(rows, dmarkets.MarketDiscoveryRow{Market: &dmarkets.Market{ID: id}})
	}
	svc := NewService(fakeMarkets{rows: rows, deleted: 2})

	board, err := svc.Board(context.Background(), " Stage ")
	if err != nil || len(board) != 120 { // the group and 120 markets, less the deleted one
		t.Fatalf("board has %d items, err %v", len(board), err)
	}
	if g := board[0]; g.TargetType != "group" || g.TargetID != 9 || len(g.Answers) != 2 || g.Answers[1].Label != "B" || g.Volume != 10 {
		t.Fatalf("group %+v", g)
	}
	if a := board[1].Answers[0]; a.Probability != 0.7 || len(a.History) != HistoryPoints || a.Label != "Yes" {
		t.Fatalf("answer %+v", a)
	}
	if board, err := svc.Board(context.Background(), " "); err != nil || len(board) != 0 {
		t.Fatalf("empty tag: %v %v", board, err)
	}
}
