package http

import (
	"encoding/json"
	"errors"
	"net/http"

	"socialpredict/handlers"
	"socialpredict/handlers/authhttp"
	"socialpredict/handlers/onboarding"
	dusers "socialpredict/internal/domain/users"
	authsvc "socialpredict/internal/service/auth"
	"socialpredict/logger"
)

type Handler struct {
	svc    *onboarding.Service
	auth   authsvc.Authenticator
	jwtKey []byte
}

func NewHandler(svc *onboarding.Service, auth authsvc.Authenticator, jwtKey []byte) *Handler {
	return &Handler{svc: svc, auth: auth, jwtKey: jwtKey}
}

// Codes travel in POST bodies rather than URLs so they stay out of request logs.
type codeReq struct {
	Code string `json:"code"`
}

type claimReq struct {
	Code          string `json:"code"`
	DisplayName   string `json:"displayName"`
	PersonalEmoji string `json:"personalEmoji"`
	Password      string `json:"password"`
}

type nicknameReq struct {
	DisplayName string `json:"displayName"`
}

type nicknameResponse struct {
	Available bool   `json:"available"`
	Message   string `json:"message,omitempty"`
}

type generateReq struct {
	Count int `json:"count"`
}

type statusResponse struct {
	Username string `json:"username"`
	Claimed  bool   `json:"claimed"`
}

// Same shape as the /v0/login result, so the frontend stores it the same way.
type loginResponse struct {
	Token              string `json:"token"`
	Username           string `json:"username"`
	UserType           string `json:"usertype"`
	ModeratorStatus    string `json:"moderatorStatus"`
	MustChangePassword bool   `json:"mustChangePassword"`
}

func (h *Handler) Status(w http.ResponseWriter, r *http.Request) {
	var in codeReq
	if !decode(w, r, &in) {
		return
	}
	username, claimed, err := h.svc.Status(in.Code)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, statusResponse{Username: username, Claimed: claimed})
}

func (h *Handler) Claim(w http.ResponseWriter, r *http.Request) {
	var in claimReq
	if !decode(w, r, &in) {
		return
	}
	user, err := h.svc.Claim(r.Context(), in.Code, in.DisplayName, in.PersonalEmoji, in.Password)
	if err != nil {
		writeError(w, err)
		return
	}
	// Issued here rather than via /v0/login: guests at the venue share one IP, and the
	// login rate limit is strict per IP.
	token, err := authsvc.IssueToken(user.Username, h.jwtKey)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusCreated, loginResponse{
		Token: token, Username: user.Username, UserType: user.UserType, ModeratorStatus: string(user.ModeratorStatus),
	})
}

// Nickname checks a nickname while the guest types it.
func (h *Handler) Nickname(w http.ResponseWriter, r *http.Request) {
	var in nicknameReq
	if !decode(w, r, &in) {
		return
	}
	available, err := h.svc.NicknameAvailable(r.Context(), in.DisplayName)
	var fieldErr *dusers.OnboardingFieldError
	switch {
	case errors.As(err, &fieldErr):
		_ = handlers.WriteResult(w, http.StatusOK, nicknameResponse{Message: fieldErr.Message})
	case err != nil:
		writeError(w, err)
	case !available:
		_ = handlers.WriteResult(w, http.StatusOK, nicknameResponse{Message: "That nickname is already taken."})
	default:
		_ = handlers.WriteResult(w, http.StatusOK, nicknameResponse{Available: true})
	}
}

func (h *Handler) AdminGenerate(w http.ResponseWriter, r *http.Request) {
	if _, authErr := authsvc.RequireStaff(h.auth, r); authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	var in generateReq
	if !decode(w, r, &in) {
		return
	}
	cards, err := h.svc.Generate(in.Count)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusCreated, cards)
}

func decode(w http.ResponseWriter, r *http.Request, into any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<10)).Decode(into); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return false
	}
	return true
}

func writeError(w http.ResponseWriter, err error) {
	var fieldErr *dusers.OnboardingFieldError
	switch {
	case errors.Is(err, onboarding.ErrInvalidCode):
		_ = handlers.WriteFailure(w, http.StatusNotFound, handlers.ReasonNotFound)
	case errors.Is(err, onboarding.ErrAlreadyClaimed):
		_ = handlers.WriteFailure(w, http.StatusConflict, handlers.ReasonInvalidState)
	case errors.Is(err, onboarding.ErrInvalidCount):
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonValidationFailed)
	case errors.Is(err, dusers.ErrDisplayNameTaken):
		_ = handlers.WriteFailureWithDetails(w, http.StatusBadRequest, handlers.ReasonValidationFailed,
			"That nickname is already taken.", map[string]any{"field": "displayName"})
	case errors.As(err, &fieldErr):
		_ = handlers.WriteFailureWithDetails(w, http.StatusBadRequest, handlers.ReasonValidationFailed,
			fieldErr.Message, map[string]any{"field": fieldErr.Field})
	default:
		logger.LogError("Onboarding", "handler", err)
		_ = handlers.WriteFailure(w, http.StatusInternalServerError, handlers.ReasonInternalError)
	}
}
