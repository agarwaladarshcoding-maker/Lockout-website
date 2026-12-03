package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"lockout-backend/internal/database"
)

var cfHTTPClient = &http.Client{Timeout: 12 * time.Second}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeJSONError(w http.ResponseWriter, message string, status int) {
	writeJSON(w, status, map[string]string{"error": message})
}

// extractSessionToken reads the session token from the httpOnly cookie,
// falling back to an Authorization Bearer header or (for WebSocket handshakes) a query parameter.
func extractSessionToken(r *http.Request, allowQuery bool) string {
	if cookie, err := r.Cookie("session_id"); err == nil && cookie.Value != "" {
		return cookie.Value
	}
	authHeader := r.Header.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		token := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		if token != "" {
			return token
		}
	}
	if allowQuery {
		if q := strings.TrimSpace(r.URL.Query().Get("token")); q != "" {
			return q
		}
	}
	return ""
}

func authenticateRequest(r *http.Request, sessionStore database.SessionStore) (int, string, error) {
	token := extractSessionToken(r, false)
	if token == "" {
		return 0, "", errors.New("missing session token")
	}
	userID, err := sessionStore.GetUserID(r.Context(), token)
	if err != nil {
		return 0, "", errors.New("session expired or invalid")
	}
	return userID, token, nil
}

// IsOriginAllowed validates HTTP/WebSocket Origin headers against ALLOWED_ORIGINS.
// When ALLOWED_ORIGINS is unset (local development), localhost origins are permitted.
func IsOriginAllowed(origin string) bool {
	if origin == "" {
		return true
	}
	allowedEnv := strings.TrimSpace(os.Getenv("ALLOWED_ORIGINS"))
	if allowedEnv == "" {
		return strings.HasPrefix(origin, "http://localhost:") ||
			strings.HasPrefix(origin, "http://127.0.0.1:") ||
			origin == "http://localhost" ||
			origin == "http://127.0.0.1"
	}

	origin = strings.TrimRight(origin, "/")
	for _, entry := range strings.Split(allowedEnv, ",") {
		pattern := strings.TrimRight(strings.TrimSpace(entry), "/")
		if pattern == "" {
			continue
		}
		if pattern == "*" || strings.EqualFold(pattern, origin) {
			return true
		}
		// Support wildcard subdomain entries such as https://*.vercel.app
		if strings.HasPrefix(pattern, "https://*.") {
			suffix := strings.TrimPrefix(pattern, "https://*")
			if strings.HasPrefix(origin, "https://") && strings.HasSuffix(strings.ToLower(origin), strings.ToLower(suffix)) {
				return true
			}
		}
	}
	return false
}

type cfUserInfoResult struct {
	Handle string `json:"handle"`
	Rating int    `json:"rating"`
}

type cfUserInfoResponse struct {
	Status  string             `json:"status"`
	Comment string             `json:"comment"`
	Result  []cfUserInfoResult `json:"result"`
}

// verifyCFHandleExists checks the Codeforces user.info API and returns the canonical handle.
func verifyCFHandleExists(ctx context.Context, handle string) (string, error) {
	infoURL := fmt.Sprintf("https://codeforces.com/api/user.info?handles=%s", url.QueryEscape(handle))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, infoURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Lockout-Web/1.0 (Competitive Programming Lockout Platform)")

	resp, err := cfHTTPClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to reach Codeforces API: %w", err)
	}
	defer resp.Body.Close()

	var parsed cfUserInfoResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", fmt.Errorf("invalid response from Codeforces API (status %d)", resp.StatusCode)
	}
	if parsed.Status != "OK" || len(parsed.Result) == 0 {
		if parsed.Comment != "" {
			return "", errors.New(parsed.Comment)
		}
		return "", fmt.Errorf("Codeforces handle %q not found", handle)
	}
	return parsed.Result[0].Handle, nil
}
