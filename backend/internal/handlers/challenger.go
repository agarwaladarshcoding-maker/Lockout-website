package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"lockout-backend/internal/models"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Request sent by the challenger (Alice)
type ChallengeRequest struct {
	OpponentIdentifier string `json:"opponent_identifier"` // "username", "cf_handle", or "email"
	OpponentInfo       string `json:"opponent_info"`       // The actual username, handle, or email value
	StartScore         int    `json:"start_score"`         // e.g. 800, 900
	MatchDuration      int    `json:"match_duration"`      // e.g. 15, 30, 45 (minutes)
	NumProblems        int    `json:"num_problems"`        // default 5
	Tiebreaker         bool   `json:"tiebreaker"`          // true or false
}

// Payload stored in Redis during the 5-minute countdown
type PendingChallengeData struct {
	ChallengeID        string `json:"challenge_id"`
	ChallengerID       int    `json:"challenger_id"`
	ChallengerUsername string `json:"challenger_username"`
	OpponentID         int    `json:"opponent_id"`
	OpponentUsername   string `json:"opponent_username"`
	StartScore         int    `json:"start_score"`
	MatchDuration      int    `json:"match_duration"`
	NumProblems        int    `json:"num_problems"`
	Tiebreaker         bool   `json:"tiebreaker"`
	Status             string `json:"status"` // "pending", "accepted", "declined"
	MatchID            int    `json:"match_id,omitempty"`
	ExpiresAt          int64  `json:"expires_at"`
}

// Response returned to the challenger immediately
type ChallengeResponse struct {
	ChallengeID      string `json:"challenge_id"`
	Message          string `json:"message"`
	ExpiresAt        int64  `json:"expires_at"`
	ExpiresInSeconds int    `json:"expires_in_seconds"`
}

func (h *AuthHandler) clearStaleMatchStatus(ctx context.Context, userID int) (bool, error) {
	busy, err := h.sessionStore.IsPlayerBusy(ctx, userID)
	if err != nil || !busy {
		return busy, err
	}
	if st, _ := h.sessionStore.GetPlayerStatus(ctx, userID); strings.HasPrefix(st, "IN_MATCH:") {
		mIDStr := strings.TrimPrefix(st, "IN_MATCH:")
		if mID, err := strconv.Atoi(mIDStr); err == nil {
			if m, err := h.userStore.GetMatchByID(ctx, mID); err == nil && m != nil {
				if m.Status != "in_progress" {
					_ = h.sessionStore.ClearPlayerInMatch(ctx, userID)
					return false, nil
				}
			}
		}
	}
	return true, nil
}

// POST /api/challenges - Creates a 5-minute challenge in Redis
func (h *AuthHandler) ChallengeNew(w http.ResponseWriter, r *http.Request) {
	challengerID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	var req ChallengeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	req.OpponentInfo = strings.TrimSpace(strings.TrimPrefix(req.OpponentInfo, "@"))

	if req.MatchDuration < 5 || req.MatchDuration > 180 ||
		req.NumProblems < 1 || req.NumProblems > 10 ||
		req.StartScore < 800 || req.StartScore > 3100 ||
		req.StartScore%100 != 0 ||
		req.OpponentIdentifier == "" || req.OpponentInfo == "" {
		writeJSONError(w, "Invalid challenge parameters (rating 800-3100 step 100, problems 1-10, duration 5-180m)", http.StatusBadRequest)
		return
	}

	challengerUser, err := h.userStore.GetUserByID(r.Context(), challengerID)
	if err != nil || challengerUser == nil {
		writeJSONError(w, "Challenger account not found", http.StatusUnauthorized)
		return
	}
	if strings.TrimSpace(challengerUser.CodeforcesHandle) == "" {
		writeJSONError(w, "Please link and verify your Codeforces handle before challenging", http.StatusBadRequest)
		return
	}

	var opponent *models.User
	switch req.OpponentIdentifier {
	case "cf_handle":
		opponent, err = h.userStore.GetUserByCodeforces(r.Context(), req.OpponentInfo)
	case "username":
		opponent, err = h.userStore.GetUserByUsername(r.Context(), req.OpponentInfo)
	case "email":
		opponent, err = h.userStore.GetUserByEmail(r.Context(), req.OpponentInfo)
	default:
		writeJSONError(w, "Invalid opponent identifier type", http.StatusBadRequest)
		return
	}

	if err != nil || opponent == nil {
		writeJSONError(w, "Opponent not found", http.StatusNotFound)
		return
	}

	if opponent.ID == challengerID {
		writeJSONError(w, "You cannot challenge yourself", http.StatusBadRequest)
		return
	}

	if strings.TrimSpace(opponent.CodeforcesHandle) == "" {
		writeJSONError(w, "Opponent has not linked a Codeforces handle yet", http.StatusBadRequest)
		return
	}

	challengerBusy, err := h.clearStaleMatchStatus(r.Context(), challengerID)
	if err != nil {
		writeJSONError(w, "Error checking challenger status", http.StatusInternalServerError)
		return
	}
	if challengerBusy {
		writeJSONError(w, "You already have an active challenge or match", http.StatusConflict)
		return
	}

	opponentBusy, err := h.clearStaleMatchStatus(r.Context(), opponent.ID)
	if err != nil {
		writeJSONError(w, "Error checking opponent status", http.StatusInternalServerError)
		return
	}
	if opponentBusy {
		writeJSONError(w, "Opponent is currently busy in a match or challenge", http.StatusConflict)
		return
	}

	challengeID, err := generateToken()
	if err != nil {
		writeJSONError(w, "Failed to generate challenge token", http.StatusInternalServerError)
		return
	}

	ttl := 300 * time.Second
	expiresAt := time.Now().Add(ttl).Unix()

	challengeData := PendingChallengeData{
		ChallengeID:        challengeID,
		ChallengerID:       challengerID,
		ChallengerUsername: challengerUser.Username,
		OpponentID:         opponent.ID,
		OpponentUsername:   opponent.Username,
		StartScore:         req.StartScore,
		MatchDuration:      req.MatchDuration,
		NumProblems:        req.NumProblems,
		Tiebreaker:         req.Tiebreaker,
		Status:             "pending",
		ExpiresAt:          expiresAt,
	}

	challengeJSON, err := json.Marshal(challengeData)
	if err != nil {
		writeJSONError(w, "Failed to serialize challenge data", http.StatusInternalServerError)
		return
	}

	if err := h.sessionStore.CreatePendingChallenge(r.Context(), challengeID, challengerID, opponent.ID, challengeJSON, ttl); err != nil {
		writeJSONError(w, "Failed to save challenge to Redis", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusCreated, ChallengeResponse{
		ChallengeID:      challengeID,
		Message:          "Challenge sent successfully",
		ExpiresAt:        expiresAt,
		ExpiresInSeconds: int(ttl.Seconds()),
	})
}

// GET /api/challenges/pending - Opponent polls this to check if someone challenged them
func (h *AuthHandler) HandleGetPendingChallenge(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	challengeID, err := h.sessionStore.GetIncomingChallenge(r.Context(), userID)
	if err != nil || challengeID == "" {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	challengeJSON, err := h.sessionStore.GetChallengeData(r.Context(), challengeID)
	if err != nil || challengeJSON == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(challengeJSON)
}

// POST /api/challenges/decline - Opponent declines the incoming challenge
func (h *AuthHandler) HandleDeclineChallenge(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	challengeID, err := h.sessionStore.GetIncomingChallenge(r.Context(), userID)
	if err != nil || challengeID == "" {
		writeJSONError(w, "No active challenge to decline", http.StatusNotFound)
		return
	}

	challengeJSON, err := h.sessionStore.GetChallengeData(r.Context(), challengeID)
	if err != nil || challengeJSON == nil {
		writeJSONError(w, "Challenge expired or not found", http.StatusNotFound)
		return
	}

	var data PendingChallengeData
	if err := json.Unmarshal(challengeJSON, &data); err != nil {
		writeJSONError(w, "Failed to parse challenge data", http.StatusInternalServerError)
		return
	}
	if data.OpponentID != userID {
		writeJSONError(w, "Forbidden", http.StatusForbidden)
		return
	}

	// Mark declined briefly so challenger's polling detects it, and clear both players' busy flags
	data.Status = "declined"
	if declinedJSON, err := json.Marshal(data); err == nil {
		_ = h.sessionStore.ClearChallenge(r.Context(), challengeID, data.ChallengerID, data.OpponentID)
		_ = h.sessionStore.UpdateChallengeData(r.Context(), challengeID, data.OpponentID, declinedJSON, 30*time.Second)
	} else {
		_ = h.sessionStore.ClearChallenge(r.Context(), challengeID, data.ChallengerID, data.OpponentID)
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Challenge declined successfully",
	})
}

func (h *AuthHandler) HandleAcceptChallenge(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	challengeID, err := h.sessionStore.GetIncomingChallenge(r.Context(), userID)
	if err != nil || challengeID == "" {
		writeJSONError(w, "No active challenge found to accept (may have expired)", http.StatusNotFound)
		return
	}

	challengeJSON, err := h.sessionStore.GetChallengeData(r.Context(), challengeID)
	if err != nil || challengeJSON == nil {
		writeJSONError(w, "Challenge data expired or not found", http.StatusGone)
		return
	}

	var data PendingChallengeData
	if err := json.Unmarshal(challengeJSON, &data); err != nil {
		writeJSONError(w, "Failed to parse challenge data", http.StatusInternalServerError)
		return
	}

	if data.OpponentID != userID {
		writeJSONError(w, "You are not authorized to accept this challenge", http.StatusForbidden)
		return
	}

	match := models.Match{
		NumberOfProblems: data.NumProblems,
		StartingRating:   data.StartScore,
		DurationMinutes:  data.MatchDuration,
		Status:           "in_progress",
		WentToTiebreaker: false,
		StartedAt:        time.Now(),
	}

	matchID, err := h.userStore.CreateMatch(r.Context(), &match, data.ChallengerID, data.OpponentID)
	if err != nil {
		writeJSONError(w, fmt.Sprintf("Failed to create match in database: %v", err), http.StatusInternalServerError)
		return
	}

	// Pick fair problems via Codeforces API (neither player has attempted; non-interactive),
	// falling back to local catalog if Codeforces API is temporarily unreachable.
	var cf1, cf2 string
	if u1, err := h.userStore.GetUserByID(r.Context(), data.ChallengerID); err == nil && u1 != nil {
		cf1 = u1.CodeforcesHandle
	}
	if u2, err := h.userStore.GetUserByID(r.Context(), data.OpponentID); err == nil && u2 != nil {
		cf2 = u2.CodeforcesHandle
	}

	// One extra problem is picked and kept hidden as the tie-breaker.
	want := match.NumberOfProblems + 1
	matchProblems, err := PickFairMatchProblems(r.Context(), cf1, cf2, data.StartScore, want)
	if err != nil || len(matchProblems) == 0 {
		matchProblems = GenerateTieredProblems(data.StartScore, want)
	}
	if len(matchProblems) == want {
		matchProblems[want-1].Tiebreaker = true
	}
	if probJSON, err := json.Marshal(matchProblems); err == nil {
		_ = h.sessionStore.StoreMatchProblems(r.Context(), matchID, probJSON, 24*time.Hour)
	}

	// Mark both players IN_MATCH in Redis
	_ = h.sessionStore.SetPlayerInMatch(r.Context(), data.ChallengerID, matchID)
	_ = h.sessionStore.SetPlayerInMatch(r.Context(), data.OpponentID, matchID)

	// Mark challenge accepted for 60s so challenger's polling detects it, while clearing incoming pointer
	// and preserving both players' IN_MATCH status.
	data.Status = "accepted"
	data.MatchID = matchID
	if updatedJSON, err := json.Marshal(data); err == nil {
		_ = h.sessionStore.UpdateChallengeData(r.Context(), challengeID, data.OpponentID, updatedJSON, 60*time.Second)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"message":  "Challenge accepted successfully",
		"match_id": matchID,
	})
}

// GET /api/challenges/status?id=<challenge_id> - Challenger polls this to see if Opponent accepted
func (h *AuthHandler) HandleGetChallengeStatus(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	challengeID := r.URL.Query().Get("id")
	if challengeID == "" {
		writeJSONError(w, "Missing challenge id parameter", http.StatusBadRequest)
		return
	}

	challengeJSON, err := h.sessionStore.GetChallengeData(r.Context(), challengeID)
	if err != nil || challengeJSON == nil {
		writeJSONError(w, "Challenge not found or expired", http.StatusNotFound)
		return
	}

	var data PendingChallengeData
	if err := json.Unmarshal(challengeJSON, &data); err != nil {
		writeJSONError(w, "Invalid challenge data", http.StatusInternalServerError)
		return
	}
	if data.ChallengerID != userID && data.OpponentID != userID {
		writeJSONError(w, "Forbidden", http.StatusForbidden)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(challengeJSON)
}

// POST /api/challenges/cancel - Challenger cancels pending challenge
func (h *AuthHandler) HandleCancelChallenge(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	challengeID := r.URL.Query().Get("id")
	if challengeID != "" {
		if challengeJSON, err := h.sessionStore.GetChallengeData(r.Context(), challengeID); err == nil && challengeJSON != nil {
			var data PendingChallengeData
			if err := json.Unmarshal(challengeJSON, &data); err == nil {
				if data.ChallengerID != userID {
					writeJSONError(w, "Forbidden: only the challenger can cancel", http.StatusForbidden)
					return
				}
				if data.Status == "pending" {
					_ = h.sessionStore.ClearChallenge(r.Context(), challengeID, data.ChallengerID, data.OpponentID)
				}
			}
		}
	}

	// Only clear status if player is currently CHALLENGING (do not wipe an active IN_MATCH)
	if st, err := h.sessionStore.GetPlayerStatus(r.Context(), userID); err == nil && st == "CHALLENGING" {
		_ = h.sessionStore.ClearPlayerInMatch(r.Context(), userID)
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Challenge cancelled successfully",
	})
}

// GET /api/matches/history - Returns match history for authenticated user
func (h *AuthHandler) HandleGetMatchHistory(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	history, err := h.userStore.GetMatchHistory(r.Context(), userID)
	if err != nil {
		writeJSONError(w, fmt.Sprintf("Failed to fetch match history: %v", err), http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"matches": history,
	})
}
