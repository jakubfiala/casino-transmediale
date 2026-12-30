package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"socialpredict/models"
	"socialpredict/models/modelstesting"
)

func TestModeratorsShareAdminAccessExceptUserManagement(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", "test-secret-key-for-testing")
	db := modelstesting.NewFakeDB(t)
	seedServerTestData(t, db)
	for name, role := range map[string][2]string{"mod": {"MODERATOR", "active"}, "benched": {"MODERATOR", "suspended"}, "plain": {"REGULAR", ""}} {
		user := modelstesting.GenerateUser(name, 0)
		user.UserType, user.ModeratorStatus = role[0], role[1]
		if err := db.Create(&user).Error; err != nil {
			t.Fatal(err)
		}
	}
	// The column defaults to true, so creating with false has no effect.
	if err := db.Model(&models.User{}).Where("1 = 1").Update("must_change_password", false).Error; err != nil {
		t.Fatal(err)
	}
	// Tags must stay editable after resolution.
	if err := db.Model(&models.Market{}).Where("id = ?", 1).Updates(map[string]any{"is_resolved": true, "resolution_result": "YES", "lifecycle_status": "resolved"}).Error; err != nil {
		t.Fatal(err)
	}
	handler := buildTestHandler(t, db)

	n := 0
	call := func(username, method, path, body string) (int, string) {
		n++
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.RemoteAddr = fmt.Sprintf("198.51.100.%d:1234", n) // keep the shared rate limiter out of the way
		req.Header.Set("Authorization", "Bearer "+modelstesting.GenerateValidJWT(username))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}
	expect := func(username, method, path, body string, want int) string {
		t.Helper()
		status, got := call(username, method, path, body)
		if status != want {
			t.Fatalf("%s %s %s: got %d, want %d: %s", username, method, path, status, want, got)
		}
		return got
	}

	expect("mod", "POST", "/v0/admin/market-tags", `{"displayName":"Stage"}`, http.StatusCreated)
	expect("mod", "POST", "/v0/admin/market-tags", `{"displayName":"Late"}`, http.StatusCreated)
	expect("mod", "PATCH", "/v0/admin/markets/1/tags", `{"tagSlugs":["stage"]}`, http.StatusOK)
	if body := expect("mod", "GET", "/v0/market-tags/stage/board", "", http.StatusOK); !strings.Contains(body, `"targetId":1`) {
		t.Fatalf("tagged market missing from the board: %s", body)
	}

	// A deactivated tag can be kept or removed, but not added back.
	expect("mod", "PATCH", "/v0/admin/market-tags/stage", `{"displayName":"Stage","isActive":false,"confirmDeactivate":true}`, http.StatusOK)
	expect("mod", "PATCH", "/v0/admin/markets/1/tags", `{"tagSlugs":["stage","late"]}`, http.StatusOK)
	expect("mod", "PATCH", "/v0/admin/markets/1/tags", `{"tagSlugs":["late"]}`, http.StatusOK)
	expect("mod", "PATCH", "/v0/admin/markets/1/tags", `{"tagSlugs":["stage","late"]}`, http.StatusBadRequest)

	// Deleting takes the tag off markets and out of the CMS, and frees its slug.
	expect("mod", "PATCH", "/v0/admin/market-tags/late", `{"displayName":"Night"}`, http.StatusOK)
	expect("mod", "PUT", "/v0/admin/content/market-discovery/late/pins", `{"pins":[{"pinType":"market","marketId":1}]}`, http.StatusOK)
	expect("mod", "PUT", "/v0/admin/content/market-discovery/markets", `{"primaryTagSlug":"late","searchScope":"tag"}`, http.StatusOK)
	expect("mod", "PUT", "/v0/admin/content/market-discovery/markets/pins", `{"pins":[{"pinType":"discovery_page","targetPageSlug":"late"},{"pinType":"discovery_page","targetPageSlug":"stage"}]}`, http.StatusOK)
	expect("plain", "DELETE", "/v0/admin/market-tags/late", "", http.StatusForbidden)
	expect("mod", "DELETE", "/v0/admin/market-tags/late", "", http.StatusOK)
	expect("mod", "DELETE", "/v0/admin/market-tags/late", "", http.StatusBadRequest)
	var assignments, topicPages int64
	db.Unscoped().Model(&models.MarketTagAssignment{}).Count(&assignments)
	db.Unscoped().Model(&models.MarketDiscoveryPage{}).Where("slug = ?", "late").Count(&topicPages)
	var pins []models.MarketDiscoveryPin
	db.Unscoped().Find(&pins)
	var top models.MarketDiscoveryPage
	db.Where("slug = ?", "markets").First(&top)
	if assignments != 0 || topicPages != 0 || len(pins) != 1 || pins[0].TargetPageSlug != "stage" || top.PrimaryTagSlug != "" || top.SearchScope != "all" {
		t.Fatalf("left behind: %d assignments, %d topic pages, pins %+v, top page %+v", assignments, topicPages, pins, top)
	}
	expect("mod", "POST", "/v0/admin/market-tags", `{"displayName":"Late"}`, http.StatusCreated)

	expect("mod", "GET", "/v0/admin/users", "", http.StatusOK)
	expect("mod", "PATCH", "/v0/admin/users/plain/role", `{"usertype":"MODERATOR","reason":"x"}`, http.StatusForbidden)
	expect("mod", "PATCH", "/v0/admin/moderators/benched/suspension", `{"suspended":false,"reason":"x"}`, http.StatusForbidden)
	expect("mod", "POST", "/v0/admin/createuser", `{"username":"sneaky"}`, http.StatusForbidden)
	expect("mod", "POST", "/v0/admin/users/plain/password-reset", "", http.StatusForbidden)
	expect("plain", "POST", "/v0/admin/users/plain/password-reset", "", http.StatusForbidden)

	for _, route := range [][2]string{
		{"GET", "/v0/admin/markets"},
		{"GET", "/v0/admin/comments"},
		{"GET", "/v0/admin/market-tags"},
		{"GET", "/v0/market-tags/stage/board"},
		{"GET", "/v0/admin/market-description-amendments"},
		{"GET", "/v0/admin/market-group-answer-additions"},
		{"PUT", "/v0/admin/content/home"},
		{"PUT", "/v0/admin/content/market-discovery/markets"},
		{"PUT", "/v0/admin/content/market-discovery/markets/pins"},
		{"PUT", "/v0/admin/content/social-share"},
		{"PUT", "/v0/admin/content/reporting-visibility"},
		{"POST", "/v0/admin/onboarding-codes"},
	} {
		if status, body := call("mod", route[0], route[1], `{}`); status == http.StatusForbidden || status == http.StatusUnauthorized {
			t.Errorf("moderator denied %s %s: %d %s", route[0], route[1], status, body)
		}
		expect("benched", route[0], route[1], `{}`, http.StatusForbidden)
		expect("plain", route[0], route[1], `{}`, http.StatusForbidden)
	}
}

func TestAdminResetsUserPassword(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", "test-secret-key-for-testing")
	db := modelstesting.NewFakeDB(t)
	seedServerTestData(t, db)
	for username, role := range map[string]string{"boss": "ADMIN", "guest": "REGULAR", "robot": "REGULAR"} {
		user := modelstesting.GenerateUser(username, 1000)
		user.UserType = role
		user.IsBot = username == "robot"
		if err := db.Create(&user).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Model(&models.User{}).Where("1 = 1").Update("must_change_password", false).Error; err != nil {
		t.Fatal(err)
	}
	handler := buildTestHandler(t, db)
	reset := func(username string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/v0/admin/users/"+username+"/password-reset", nil)
		req.Header.Set("Authorization", "Bearer "+modelstesting.GenerateValidJWT("boss"))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	for username, mustChange := range map[string]bool{"guest": true, "robot": false} {
		rec := reset(username)
		var body struct {
			Result struct{ Password string }
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != http.StatusOK || len(body.Result.Password) != 16 {
			t.Fatalf("reset %s: %d %v", username, rec.Code, err)
		}
		var user models.User
		if err := db.Where("username = ?", username).First(&user).Error; err != nil {
			t.Fatal(err)
		}
		if !user.CheckPasswordHash(body.Result.Password) || user.MustChangePassword != mustChange {
			t.Fatalf("%s: new password not stored, or mustChangePassword = %v", username, user.MustChangePassword)
		}
	}
	if rec := reset("nobody"); rec.Code != http.StatusNotFound {
		t.Fatalf("unknown user: got %d", rec.Code)
	}
}
