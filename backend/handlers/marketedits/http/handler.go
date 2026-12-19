package http

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"socialpredict/handlers"
	"socialpredict/handlers/authhttp"
	"socialpredict/handlers/marketedits"
	authsvc "socialpredict/internal/service/auth"
	"socialpredict/logger"
	"socialpredict/models"

	"github.com/gorilla/mux"
)

type Handler struct {
	svc  *marketedits.Service
	auth authsvc.Authenticator
}

func NewHandler(svc *marketedits.Service, auth authsvc.Authenticator) *Handler {
	return &Handler{svc: svc, auth: auth}
}

type editReq struct {
	QuestionTitle string `json:"questionTitle"`
	Description   string `json:"description"`
}

func (h *Handler) EditMarket(w http.ResponseWriter, r *http.Request) {
	h.edit(w, r, func(editor string, id int64, in editReq) (*marketedits.Text, error) {
		return h.svc.EditMarket(editor, id, in.QuestionTitle, in.Description)
	})
}

func (h *Handler) EditGroup(w http.ResponseWriter, r *http.Request) {
	h.edit(w, r, func(editor string, id int64, in editReq) (*marketedits.Text, error) {
		text, _, err := h.svc.EditGroup(editor, id, in.QuestionTitle, in.Description)
		return text, err
	})
}

func (h *Handler) DeleteMarket(w http.ResponseWriter, r *http.Request) {
	h.delete(w, r, h.svc.DeleteMarket)
}

func (h *Handler) DeleteGroup(w http.ResponseWriter, r *http.Request) {
	h.delete(w, r, h.svc.DeleteGroup)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request, apply func(actor string, id int64) error) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := apply(user.Username, id); err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) MarketHistory(w http.ResponseWriter, r *http.Request) {
	h.history(w, r, models.CommentTargetMarket)
}

func (h *Handler) GroupHistory(w http.ResponseWriter, r *http.Request) {
	h.history(w, r, models.CommentTargetGroup)
}

func (h *Handler) edit(w http.ResponseWriter, r *http.Request, apply func(editor string, id int64, in editReq) (*marketedits.Text, error)) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in editReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	text, err := apply(user.Username, id, in)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, text)
}

func (h *Handler) history(w http.ResponseWriter, r *http.Request, targetType string) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	edits, err := h.svc.History(targetType, id)
	if err != nil {
		writeError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, edits)
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(mux.Vars(r)["id"], 10, 64)
	if err != nil || id <= 0 {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return 0, false
	}
	return id, true
}

func writeError(w http.ResponseWriter, err error) {
	var invalid *marketedits.InvalidInputError
	switch {
	case errors.As(err, &invalid):
		_ = handlers.WriteFailureWithDetails(w, http.StatusBadRequest, handlers.ReasonValidationFailed, invalid.Message, nil)
	case errors.Is(err, marketedits.ErrNotFound):
		_ = handlers.WriteFailure(w, http.StatusNotFound, handlers.ReasonMarketNotFound)
	case errors.Is(err, marketedits.ErrForbidden), errors.Is(err, marketedits.ErrNotStaff):
		_ = handlers.WriteFailure(w, http.StatusForbidden, handlers.ReasonAuthorizationDenied)
	case errors.Is(err, marketedits.ErrResolved), errors.Is(err, marketedits.ErrInGroup):
		_ = handlers.WriteFailureWithDetails(w, http.StatusConflict, handlers.ReasonInvalidState, err.Error(), nil)
	default:
		logger.LogError("MarketEdits", "handler", err)
		_ = handlers.WriteFailure(w, http.StatusInternalServerError, handlers.ReasonInternalError)
	}
}
