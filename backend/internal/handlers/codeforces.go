package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Request & Response Structs for Codeforces Verification

type StartCFRequest struct {
	Handle string `json:"codeforces_handle"`
}

type StartCFResponse struct {
	Message          string `json:"message"`
	Problem          string `json:"problem"`
	ExpiresInSeconds int    `json:"expires_in_seconds"`
}

type VerifyCFResponse struct {
	Message string       `json:"message"`
	User    UserResponse `json:"user"`
}

// Codeforces Public API Structs

type CFProblem struct {
	ContestID int    `json:"contestId"`
	Index     string `json:"index"`
	Name      string `json:"name"`
}

type CFSubmission struct {
	ID                  int64     `json:"id"`
	ContestID           int       `json:"contestId"`
	Problem             CFProblem `json:"problem"`
	Verdict             string    `json:"verdict"`             // Expected: "COMPILATION_ERROR" or "OK"
	CreationTimeSeconds int64     `json:"creationTimeSeconds"` // Epoch timestamp in seconds
}

type CFStatusResponse struct {
	Status  string         `json:"status"`
	Comment string         `json:"comment"`
	Result  []CFSubmission `json:"result"`
}

// Step 1: POST /api/onboarding/codeforces/start
// Initiates the 5-minute verification window and saves pending handle in Redis
func (h *AuthHandler) HandleStartCFVerification(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	var req StartCFRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid JSON format", http.StatusBadRequest)
		return
	}

	handle := strings.TrimSpace(strings.TrimPrefix(req.Handle, "@"))
	if handle == "" {
		writeJSONError(w, "Handle cannot be empty", http.StatusBadRequest)
		return
	}

	canonicalHandle, err := verifyCFHandleExists(r.Context(), handle)
	if err != nil {
		writeJSONError(w, err.Error(), http.StatusBadRequest)
		return
	}

	existingUser, _ := h.userStore.GetUserByCodeforces(r.Context(), canonicalHandle)
	if existingUser != nil && existingUser.ID != userID {
		writeJSONError(w, "This Codeforces handle is already linked to another account", http.StatusConflict)
		return
	}

	verificationTTL := 300 * time.Second
	if err := h.sessionStore.SetCFVerification(r.Context(), userID, canonicalHandle, verificationTTL); err != nil {
		writeJSONError(w, "Failed to start verification window in Redis", http.StatusInternalServerError)
		return
	}

	_ = h.userStore.UpdateOnboardingStep(r.Context(), userID, "VERIFY_CODEFORCES")

	writeJSON(w, http.StatusOK, StartCFResponse{
		Message:          "Verification started",
		Problem:          "1A",
		ExpiresInSeconds: int(verificationTTL.Seconds()),
	})
}

// Step 2: POST /api/onboarding/codeforces/verify
// Checks Codeforces API for a COMPILATION_ERROR on problem 1A within the 5-minute window
func (h *AuthHandler) HandleVerifyCF(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	handle, err := h.sessionStore.GetCFVerification(r.Context(), userID)
	if err != nil || handle == "" {
		writeJSONError(w, "Verification window expired. Please enter your handle again.", http.StatusGone)
		return
	}

	cfURL := fmt.Sprintf("https://codeforces.com/api/user.status?handle=%s&from=1&count=10", url.QueryEscape(handle))
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, cfURL, nil)
	if err != nil {
		writeJSONError(w, "Failed to create Codeforces request", http.StatusInternalServerError)
		return
	}
	req.Header.Set("User-Agent", "Lockout-Web/1.0 (Competitive Programming Lockout Platform)")

	resp, err := cfHTTPClient.Do(req)
	if err != nil {
		writeJSONError(w, "Failed to connect to Codeforces API", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		writeJSONError(w, fmt.Sprintf("Codeforces API returned HTTP %d", resp.StatusCode), http.StatusBadGateway)
		return
	}

	var cfStatus CFStatusResponse
	if err := json.NewDecoder(resp.Body).Decode(&cfStatus); err != nil {
		writeJSONError(w, "Failed to parse Codeforces API response", http.StatusInternalServerError)
		return
	}

	if cfStatus.Status != "OK" {
		writeJSONError(w, fmt.Sprintf("Codeforces error: %s", cfStatus.Comment), http.StatusBadRequest)
		return
	}

	// Verify that problem 1A has a COMPILATION_ERROR submitted within the last 5 minutes (+30s buffer)
	fiveMinutesAgo := time.Now().Unix() - 330
	verified := false

	for _, sub := range cfStatus.Result {
		cID := sub.Problem.ContestID
		if cID == 0 {
			cID = sub.ContestID
		}
		isProblem1A := cID == 1 && strings.EqualFold(sub.Problem.Index, "A")
		isCompilationError := strings.EqualFold(sub.Verdict, "COMPILATION_ERROR")
		isWithinWindow := sub.CreationTimeSeconds >= fiveMinutesAgo

		if isProblem1A && isCompilationError && isWithinWindow {
			verified = true
			break
		}
	}

	if !verified {
		writeJSONError(w, "No compilation error found on problem 1A submitted within the last 5 minutes. Please try again.", http.StatusBadRequest)
		return
	}

	if err := h.userStore.UpdateCodeforcesHandle(r.Context(), userID, handle); err != nil {
		writeJSONError(w, "Failed to update Codeforces handle in database", http.StatusInternalServerError)
		return
	}

	if err := h.userStore.UpdateOnboardingStep(r.Context(), userID, "COMPLETED"); err != nil {
		writeJSONError(w, "Failed to update onboarding step", http.StatusInternalServerError)
		return
	}

	user, err := h.userStore.GetUserByID(r.Context(), userID)
	if err != nil {
		writeJSONError(w, "Failed to fetch updated profile", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, VerifyCFResponse{
		Message: "Codeforces handle verified successfully",
		User:    toUserResponse(user),
	})
}

// Step 3: POST /api/onboarding/codeforces/direct-link
// Allows direct linking of a verified Codeforces handle (still validates handle exists on Codeforces)
func (h *AuthHandler) HandleDirectLinkCF(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	var req StartCFRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid JSON format", http.StatusBadRequest)
		return
	}

	handle := strings.TrimSpace(strings.TrimPrefix(req.Handle, "@"))
	if handle == "" {
		writeJSONError(w, "Handle cannot be empty", http.StatusBadRequest)
		return
	}

	canonicalHandle, err := verifyCFHandleExists(r.Context(), handle)
	if err != nil {
		writeJSONError(w, err.Error(), http.StatusBadRequest)
		return
	}

	existingUser, _ := h.userStore.GetUserByCodeforces(r.Context(), canonicalHandle)
	if existingUser != nil && existingUser.ID != userID {
		writeJSONError(w, "This Codeforces handle is already linked to another account", http.StatusConflict)
		return
	}

	if err := h.userStore.UpdateCodeforcesHandle(r.Context(), userID, canonicalHandle); err != nil {
		writeJSONError(w, "Failed to update Codeforces handle in database", http.StatusInternalServerError)
		return
	}

	if err := h.userStore.UpdateOnboardingStep(r.Context(), userID, "COMPLETED"); err != nil {
		writeJSONError(w, "Failed to update onboarding step", http.StatusInternalServerError)
		return
	}

	user, err := h.userStore.GetUserByID(r.Context(), userID)
	if err != nil {
		writeJSONError(w, "Failed to fetch updated profile", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, VerifyCFResponse{
		Message: "Codeforces handle linked successfully",
		User:    toUserResponse(user),
	})
}
