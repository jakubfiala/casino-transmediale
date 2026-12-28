package http

import (
	"net/http"

	"socialpredict/handlers"
	"socialpredict/handlers/authhttp"
	"socialpredict/handlers/tagboard"
	authsvc "socialpredict/internal/service/auth"
	"socialpredict/logger"

	"github.com/gorilla/mux"
)

type Handler struct {
	svc  *tagboard.Service
	auth authsvc.Authenticator
}

func NewHandler(svc *tagboard.Service, auth authsvc.Authenticator) *Handler {
	return &Handler{svc: svc, auth: auth}
}

func (h *Handler) Board(w http.ResponseWriter, r *http.Request) {
	if _, authErr := authsvc.RequireStaff(h.auth, r); authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	items, err := h.svc.Board(r.Context(), mux.Vars(r)["slug"])
	if err != nil {
		logger.LogError("TagBoard", "Board", err)
		_ = handlers.WriteFailure(w, http.StatusInternalServerError, handlers.ReasonInternalError)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, items)
}
