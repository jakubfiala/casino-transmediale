package http

import (
	"encoding/json"
	"errors"
	"net/http"

	"socialpredict/handlers"
	"socialpredict/handlers/authhttp"
	"socialpredict/handlers/games"
	dusers "socialpredict/internal/domain/users"
	authsvc "socialpredict/internal/service/auth"
	"socialpredict/logger"
)

// PlayerHeader carries a second player's token; without it, requests act for the signed-in user.
const PlayerHeader = "X-Game-Player"

type Handler struct {
	svc  *games.Service
	auth authsvc.Authenticator
}

func NewHandler(svc *games.Service, auth authsvc.Authenticator) *Handler {
	return &Handler{svc: svc, auth: auth}
}

type settingsBody struct {
	HappyHour bool `json:"happyHour"`
}

type meResponse struct {
	*games.Player
	MaxChange int64 `json:"maxChange"`
}

func (h *Handler) GetSettings(w http.ResponseWriter, r *http.Request) {
	on, err := h.svc.HappyHour()
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, settingsBody{HappyHour: on})
}

func (h *Handler) SetSettings(w http.ResponseWriter, r *http.Request) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	if dusers.NormalizeUserType(user.UserType) != dusers.UserTypeAdmin && !user.IsActiveModerator() {
		_ = handlers.WriteFailure(w, http.StatusForbidden, handlers.ReasonAuthorizationDenied)
		return
	}
	var in settingsBody
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	if err := h.svc.SetHappyHour(in.HappyHour, user.Username); err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, in)
}

func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	username, ok := h.player(w, r)
	if !ok {
		return
	}
	player, err := h.svc.Player(username)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, meResponse{Player: player, MaxChange: games.MaxChange})
}

func (h *Handler) Adjust(w http.ResponseWriter, r *http.Request) {
	username, ok := h.player(w, r)
	if !ok {
		return
	}
	var in struct {
		GameID string `json:"gameId"`
		Amount int64  `json:"amount"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	balance, err := h.svc.Adjust(username, in.GameID, in.Amount)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, map[string]int64{"balance": balance})
}

func (h *Handler) SignInPlayer(w http.ResponseWriter, r *http.Request) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil || in.Username == "" || in.Password == "" {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	token, player, err := h.svc.SignInPlayer(user.Username, in.Username, in.Password)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, struct {
		Token string `json:"token"`
		*games.Player
	}{token, player})
}

// player resolves who a request acts for: the signed-in user, or the second player named by
// PlayerHeader, whose token is only valid alongside the session it was issued to.
func (h *Handler) player(w http.ResponseWriter, r *http.Request) (string, bool) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return "", false
	}
	token := r.Header.Get(PlayerHeader)
	if token == "" {
		return user.Username, true
	}
	username, err := h.svc.PlayerFromToken(user.Username, token)
	if err != nil {
		writeError(w, err)
		return "", false
	}
	return username, true
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, games.ErrInvalidGame), errors.Is(err, games.ErrInvalidAmount), errors.Is(err, games.ErrSamePlayer):
		_ = handlers.WriteFailureWithDetails(w, http.StatusBadRequest, handlers.ReasonValidationFailed, err.Error(), nil)
	case errors.Is(err, games.ErrInsufficientFunds):
		_ = handlers.WriteFailure(w, http.StatusUnprocessableEntity, handlers.ReasonInsufficientBalance)
	case errors.Is(err, games.ErrRateLimited):
		_ = handlers.WriteFailure(w, http.StatusTooManyRequests, handlers.ReasonRateLimited)
	// 403, not 401: the browser's own session is fine, and clients treat 401 as "log in again".
	case errors.Is(err, games.ErrBadCredentials), errors.Is(err, games.ErrInvalidPlayerToken):
		_ = handlers.WriteFailureWithDetails(w, http.StatusForbidden, handlers.ReasonAuthorizationDenied, err.Error(), nil)
	case errors.Is(err, games.ErrUserNotFound):
		_ = handlers.WriteFailure(w, http.StatusNotFound, handlers.ReasonUserNotFound)
	default:
		logger.LogError("Games", "handler", err)
		_ = handlers.WriteFailure(w, http.StatusInternalServerError, handlers.ReasonInternalError)
	}
}
