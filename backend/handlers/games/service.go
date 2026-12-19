// Package games backs the casino games at /games: the happy hour switch, players' balances,
// and the second player's sign-in for multiplayer games.
//
// Games run in the browser, so the server can't know whether a win was real. It limits the
// damage instead: each change is capped at MaxChange, each player gets at most
// MaxChangesPerMinute changes, and every change is logged in game_transactions.
package games

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"socialpredict/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	// MaxChange is the most a single win or loss may move a balance.
	MaxChange int64 = 100
	// MaxChangesPerMinute limits balance changes per player.
	MaxChangesPerMinute = 60
	// PlayerTokenTTL is how long a second player stays signed in to a game.
	PlayerTokenTTL = 2 * time.Hour
)

var (
	ErrInvalidGame        = errors.New("invalid game id")
	ErrInvalidAmount      = errors.New("amount must be non-zero and within the per-change limit")
	ErrInsufficientFunds  = errors.New("not enough money")
	ErrRateLimited        = errors.New("too many balance changes, slow down")
	ErrUserNotFound       = errors.New("player not found")
	ErrBadCredentials     = errors.New("wrong username or password")
	ErrSamePlayer         = errors.New("the second player must be someone else")
	ErrInvalidPlayerToken = errors.New("invalid or expired player token")
)

var gameIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)

// Player is what a game may know about a player: no username, only the public display name.
// Balance is the player's credit (account balance plus the allowed debt), the figure the site
// header shows, so the casino and the market agree on what a player can spend.
type Player struct {
	DisplayName string `json:"displayName"`
	Balance     int64  `json:"balance"`
}

type Service struct {
	db      *gorm.DB
	maxDebt int64
	key     []byte
	now func() time.Time

	mu      sync.Mutex
	windows map[string]rateWindow
}

type rateWindow struct {
	minute int64
	count  int
}

// NewService takes the economics' maximum debt, so balances are credit like everywhere else,
// and the JWT signing key; second-player tokens are signed with a key derived from it.
func NewService(db *gorm.DB, maxDebt int64, signingKey []byte) *Service {
	mac := hmac.New(sha256.New, signingKey)
	mac.Write([]byte("socialpredict games player token v1"))
	return &Service{db: db, maxDebt: maxDebt, key: mac.Sum(nil), now: time.Now, windows: map[string]rateWindow{}}
}

func (s *Service) HappyHour() (bool, error) {
	var settings models.GameSettings
	err := s.db.Where("id = ?", 1).Limit(1).Find(&settings).Error
	return settings.HappyHour, err
}

func (s *Service) SetHappyHour(on bool, by string) error {
	row := models.GameSettings{ID: 1, HappyHour: on, UpdatedBy: by, UpdatedAt: s.now()}
	return s.db.Clauses(clause.OnConflict{UpdateAll: true}).Create(&row).Error
}

func (s *Service) Player(username string) (*Player, error) {
	var user models.User
	if err := s.db.Select("display_name", "account_balance").Where("username = ?", username).First(&user).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrUserNotFound
		}
		return nil, err
	}
	return &Player{DisplayName: user.DisplayName, Balance: user.AccountBalance + s.maxDebt}, nil
}

// Adjust adds (positive amount) or removes (negative) money; removing never takes credit below 0.
func (s *Service) Adjust(username, gameID string, amount int64) (int64, error) {
	if !gameIDPattern.MatchString(gameID) {
		return 0, ErrInvalidGame
	}
	if amount == 0 || amount > MaxChange || amount < -MaxChange {
		return 0, ErrInvalidAmount
	}
	if !s.allow(username) {
		return 0, ErrRateLimited
	}
	var balance int64
	err := s.db.Transaction(func(tx *gorm.DB) error {
		update := tx.Model(&models.User{}).Where("username = ?", username)
		if amount < 0 {
			update = update.Where("account_balance + ? >= ?", amount, -s.maxDebt)
		}
		res := update.Update("account_balance", gorm.Expr("account_balance + ?", amount))
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			if _, err := s.playerIn(tx, username); err != nil {
				return err
			}
			return ErrInsufficientFunds
		}
		player, err := s.playerIn(tx, username)
		if err != nil {
			return err
		}
		balance = player.Balance
		return tx.Create(&models.GameTransaction{Username: username, GameID: gameID, Amount: amount, BalanceAfter: balance - s.maxDebt}).Error
	})
	return balance, err
}

func (s *Service) playerIn(tx *gorm.DB, username string) (*Player, error) {
	return (&Service{db: tx, maxDebt: s.maxDebt}).Player(username)
}

func (s *Service) allow(username string) bool {
	minute := s.now().Unix() / 60
	s.mu.Lock()
	defer s.mu.Unlock()
	w := s.windows[username]
	if w.minute != minute {
		w = rateWindow{minute: minute}
	}
	if w.count >= MaxChangesPerMinute {
		return false
	}
	w.count++
	s.windows[username] = w
	if len(s.windows) > 10000 { // forget old windows so the map can't grow without bound
		for name, old := range s.windows {
			if old.minute != minute {
				delete(s.windows, name)
			}
		}
	}
	return true
}

// SignInPlayer checks a second player's password and returns a token that only lets
// primary's games act for them. The browser's own session is untouched.
func (s *Service) SignInPlayer(primary, username, password string) (string, *Player, error) {
	username = strings.TrimSpace(username)
	var user models.User
	if err := s.db.Where("username = ?", username).First(&user).Error; err != nil || !user.CheckPasswordHash(password) {
		return "", nil, ErrBadCredentials
	}
	if user.Username == primary {
		return "", nil, ErrSamePlayer
	}
	payload := user.Username + "\n" + primary + "\n" + strconv.FormatInt(s.now().Add(PlayerTokenTTL).Unix(), 10)
	token := base64.RawURLEncoding.EncodeToString([]byte(payload)) + "." + base64.RawURLEncoding.EncodeToString(s.sign(payload))
	return token, &Player{DisplayName: user.DisplayName, Balance: user.AccountBalance + s.maxDebt}, nil
}

// PlayerFromToken returns the second player's username, if the token was issued to primary and hasn't expired.
func (s *Service) PlayerFromToken(primary, token string) (string, error) {
	encoded, sig, ok := strings.Cut(token, ".")
	payloadBytes, err1 := base64.RawURLEncoding.DecodeString(encoded)
	sigBytes, err2 := base64.RawURLEncoding.DecodeString(sig)
	if !ok || err1 != nil || err2 != nil || !hmac.Equal(sigBytes, s.sign(string(payloadBytes))) {
		return "", ErrInvalidPlayerToken
	}
	parts := strings.Split(string(payloadBytes), "\n")
	if len(parts) != 3 || parts[1] != primary {
		return "", ErrInvalidPlayerToken
	}
	expires, err := strconv.ParseInt(parts[2], 10, 64)
	if err != nil || s.now().Unix() > expires {
		return "", ErrInvalidPlayerToken
	}
	return parts[0], nil
}

func (s *Service) sign(payload string) []byte {
	mac := hmac.New(sha256.New, s.key)
	mac.Write([]byte(payload))
	return mac.Sum(nil)
}
