package http

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"socialpredict/handlers"
	"socialpredict/handlers/authhttp"
	"socialpredict/handlers/comments"
	authsvc "socialpredict/internal/service/auth"
	"socialpredict/logger"
	"socialpredict/models"

	"github.com/gorilla/mux"
)

type Handler struct {
	svc  *comments.Service
	auth authsvc.Authenticator
}

func NewHandler(svc *comments.Service, auth authsvc.Authenticator) *Handler {
	return &Handler{svc: svc, auth: auth}
}

type createReq struct {
	Body     string `json:"body"`
	ParentID *int64 `json:"parentId"`
}

type editReq struct {
	Body string `json:"body"`
}

type voteReq struct {
	Value int `json:"value"`
}

type moderateReq struct {
	Hidden *bool `json:"hidden"`
}

// ListForMarket and ListForGroup are public; a valid token adds the viewer's own votes.
// Counts serves GET /v0/comments/counts?markets=1,2&groups=3, public, for market cards.
func (h *Handler) Counts(w http.ResponseWriter, r *http.Request) {
	markets, okM := idList(r.URL.Query().Get("markets"))
	groups, okG := idList(r.URL.Query().Get("groups"))
	if !okM || !okG {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	counts, err := h.svc.CountVisible(markets, groups)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, counts)
}

// idList parses "1,2,3"; empty is an empty list.
func idList(raw string) ([]int64, bool) {
	if strings.TrimSpace(raw) == "" {
		return nil, true
	}
	parts := strings.Split(raw, ",")
	ids := make([]int64, 0, len(parts))
	for _, p := range parts {
		id, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64)
		if err != nil || id <= 0 {
			return nil, false
		}
		ids = append(ids, id)
	}
	return ids, true
}

func (h *Handler) ListForMarket(w http.ResponseWriter, r *http.Request) {
	h.list(w, r, models.CommentTargetMarket)
}

func (h *Handler) ListForGroup(w http.ResponseWriter, r *http.Request) {
	h.list(w, r, models.CommentTargetGroup)
}

func (h *Handler) CreateForMarket(w http.ResponseWriter, r *http.Request) {
	h.create(w, r, models.CommentTargetMarket)
}

func (h *Handler) CreateForGroup(w http.ResponseWriter, r *http.Request) {
	h.create(w, r, models.CommentTargetGroup)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request, targetType string) {
	targetID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	viewer := ""
	if r.Header.Get("Authorization") != "" {
		// An expired or bad token still gets the public view rather than an error.
		if user, authErr := h.auth.RequireUser(r); authErr == nil {
			viewer = user.Username
		}
	}
	items, err := h.svc.List(targetType, targetID, viewer)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, items)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request, targetType string) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	targetID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var in createReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	item, err := h.svc.Create(targetType, targetID, in.ParentID, user.Username, in.Body)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusCreated, item)
}

func (h *Handler) Vote(w http.ResponseWriter, r *http.Request) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	commentID, ok := pathID(w, r, "commentId")
	if !ok {
		return
	}
	var in voteReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	item, err := h.svc.Vote(commentID, user.Username, in.Value)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, item)
}

// Edit and Delete act only on the caller's own comments.
func (h *Handler) Edit(w http.ResponseWriter, r *http.Request) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	commentID, ok := pathID(w, r, "commentId")
	if !ok {
		return
	}
	var in editReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	item, err := h.svc.Edit(commentID, user.Username, in.Body)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, item)
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	user, authErr := h.auth.CurrentUser(r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	commentID, ok := pathID(w, r, "commentId")
	if !ok {
		return
	}
	item, err := h.svc.Delete(commentID, user.Username)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, item)
}

func (h *Handler) AdminList(w http.ResponseWriter, r *http.Request) {
	if _, authErr := authsvc.RequireStaff(h.auth, r); authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	items, err := h.svc.AdminList(r.URL.Query().Get("status") == "hidden")
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, items)
}

func (h *Handler) AdminModerate(w http.ResponseWriter, r *http.Request) {
	admin, authErr := authsvc.RequireStaff(h.auth, r)
	if authErr != nil {
		_ = authhttp.WriteFailure(w, authErr)
		return
	}
	commentID, ok := pathID(w, r, "commentId")
	if !ok {
		return
	}
	var in moderateReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil || in.Hidden == nil {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return
	}
	item, err := h.svc.SetHidden(commentID, *in.Hidden, admin.Username)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	_ = handlers.WriteResult(w, http.StatusOK, item)
}

func pathID(w http.ResponseWriter, r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(mux.Vars(r)[name], 10, 64)
	if err != nil || id <= 0 {
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonInvalidRequest)
		return 0, false
	}
	return id, true
}

func writeServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, comments.ErrTargetNotFound), errors.Is(err, comments.ErrCommentNotFound):
		_ = handlers.WriteFailure(w, http.StatusNotFound, handlers.ReasonNotFound)
	case errors.Is(err, comments.ErrInvalidBody), errors.Is(err, comments.ErrInvalidParent),
		errors.Is(err, comments.ErrInvalidVote), errors.Is(err, comments.ErrInvalidTarget), errors.Is(err, comments.ErrTooManyTargets):
		_ = handlers.WriteFailure(w, http.StatusBadRequest, handlers.ReasonValidationFailed)
	case errors.Is(err, comments.ErrNotAuthor):
		_ = handlers.WriteFailure(w, http.StatusForbidden, handlers.ReasonAuthorizationDenied)
	case errors.Is(err, comments.ErrCommentHidden):
		_ = handlers.WriteFailure(w, http.StatusConflict, handlers.ReasonInvalidState)
	default:
		logger.LogError("Comments", "handler", err)
		_ = handlers.WriteFailure(w, http.StatusInternalServerError, handlers.ReasonInternalError)
	}
}
