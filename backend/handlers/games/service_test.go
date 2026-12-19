package games

import (
	"errors"
	"testing"
	"time"

	"socialpredict/models"
	"socialpredict/models/modelstesting"
)

func TestAdjustCapsRateLimitsAndNeverGoesBelowZero(t *testing.T) {
	db := modelstesting.NewFakeDB(t)
	alice := modelstesting.GenerateUser("alice", 50)
	if err := db.Create(&alice).Error; err != nil {
		t.Fatal(err)
	}
	svc := NewService(db, 0, []byte("k"))
	now := time.Unix(6000, 0)
	svc.now = func() time.Time { return now }

	if bal, err := svc.Adjust("alice", "slots", -30); err != nil || bal != 20 {
		t.Fatalf("lose 30: %d %v", bal, err)
	}
	if _, err := svc.Adjust("alice", "slots", -21); !errors.Is(err, ErrInsufficientFunds) {
		t.Fatalf("overdraw: %v", err)
	}
	if bal, err := svc.Adjust("alice", "slots", MaxChange); err != nil || bal != 20+MaxChange {
		t.Fatalf("win: %d %v", bal, err)
	}
	for _, bad := range []struct {
		game   string
		amount int64
		want   error
	}{{"slots", 0, ErrInvalidAmount}, {"slots", MaxChange + 1, ErrInvalidAmount}, {"slots", -MaxChange - 1, ErrInvalidAmount}, {"../x", 1, ErrInvalidGame}} {
		if _, err := svc.Adjust("alice", bad.game, bad.amount); !errors.Is(err, bad.want) {
			t.Fatalf("%+v: %v", bad, err)
		}
	}
	if _, err := svc.Adjust("nobody", "slots", 1); !errors.Is(err, ErrUserNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
	var logged int64
	db.Model(&models.GameTransaction{}).Where("username = ?", "alice").Count(&logged)
	if logged != 2 {
		t.Fatalf("logged %d transactions, want 2", logged)
	}

	svc.windows = map[string]rateWindow{}
	for i := 0; i < MaxChangesPerMinute; i++ {
		if _, err := svc.Adjust("alice", "slots", 1); err != nil {
			t.Fatalf("change %d: %v", i, err)
		}
	}
	if _, err := svc.Adjust("alice", "slots", 1); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("over the limit: %v", err)
	}
	now = now.Add(time.Minute)
	if _, err := svc.Adjust("alice", "slots", 1); err != nil {
		t.Fatalf("next minute: %v", err)
	}
}

func TestSecondPlayerTokenIsBoundToPrimaryAndExpires(t *testing.T) {
	db := modelstesting.NewFakeDB(t)
	for _, name := range []string{"alice", "bob"} {
		u := modelstesting.GenerateUser(name, 10)
		if err := u.HashPassword("pw-" + name); err != nil {
			t.Fatal(err)
		}
		if err := db.Create(&u).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := NewService(db, 0, []byte("k"))
	now := time.Unix(6000, 0)
	svc.now = func() time.Time { return now }

	if _, _, err := svc.SignInPlayer("alice", "bob", "wrong"); !errors.Is(err, ErrBadCredentials) {
		t.Fatalf("wrong password: %v", err)
	}
	if _, _, err := svc.SignInPlayer("alice", "alice", "pw-alice"); !errors.Is(err, ErrSamePlayer) {
		t.Fatalf("same player: %v", err)
	}
	token, player, err := svc.SignInPlayer("alice", "bob", "pw-bob")
	if err != nil || player.Balance != 10 {
		t.Fatalf("sign in: %+v %v", player, err)
	}
	if name, err := svc.PlayerFromToken("alice", token); err != nil || name != "bob" {
		t.Fatalf("token: %q %v", name, err)
	}
	if _, err := svc.PlayerFromToken("mallory", token); !errors.Is(err, ErrInvalidPlayerToken) {
		t.Fatalf("other primary: %v", err)
	}
	if _, err := svc.PlayerFromToken("alice", token+"x"); !errors.Is(err, ErrInvalidPlayerToken) {
		t.Fatalf("tampered: %v", err)
	}
	now = now.Add(PlayerTokenTTL + time.Second)
	if _, err := svc.PlayerFromToken("alice", token); !errors.Is(err, ErrInvalidPlayerToken) {
		t.Fatalf("expired: %v", err)
	}
}

func TestHappyHourToggle(t *testing.T) {
	svc := NewService(modelstesting.NewFakeDB(t), 0, []byte("k"))
	for _, want := range []bool{false, true, false} {
		if err := svc.SetHappyHour(want, "mod"); err != nil {
			t.Fatal(err)
		}
		if on, err := svc.HappyHour(); err != nil || on != want {
			t.Fatalf("happy hour = %v %v, want %v", on, err, want)
		}
	}
}

func TestBalancesAreCreditIncludingAllowedDebt(t *testing.T) {
	db := modelstesting.NewFakeDB(t)
	owes := modelstesting.GenerateUser("owes", -40)
	if err := db.Create(&owes).Error; err != nil {
		t.Fatal(err)
	}
	svc := NewService(db, 500, []byte("k"))
	if p, err := svc.Player("owes"); err != nil || p.Balance != 460 {
		t.Fatalf("credit = %+v %v, want 460", p, err)
	}
	if bal, err := svc.Adjust("owes", "slots", -60); err != nil || bal != 400 {
		t.Fatalf("bet from credit: %d %v", bal, err)
	}
	db.Model(&models.User{}).Where("username = ?", "owes").Update("account_balance", -450)
	if _, err := svc.Adjust("owes", "slots", -51); !errors.Is(err, ErrInsufficientFunds) {
		t.Fatalf("past the debt limit: %v", err)
	}
	if bal, err := svc.Adjust("owes", "slots", -50); err != nil || bal != 0 {
		t.Fatalf("down to zero credit: %d %v", bal, err)
	}
	var logged models.GameTransaction
	db.Order("id DESC").First(&logged)
	if logged.BalanceAfter != -500 {
		t.Fatalf("log keeps the account balance: %d", logged.BalanceAfter)
	}
}
