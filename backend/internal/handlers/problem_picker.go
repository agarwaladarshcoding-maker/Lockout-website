package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"lockout-backend/internal/ws"
)

type ProblemPickerRequest struct {
	ChallengerId       string `json:"challenger_id"`
	OpponentId         string `json:"opponent_id"`
	ChallengerUsername string `json:"challenger_username"`
	OpponentUsername   string `json:"opponent_username"`
	StartScore         int    `json:"start_score"`
	NumProblems        int    `json:"num_problems"`
	Tiebreaker         bool   `json:"tiebreaker"`
}

type ProblemPickerResponse struct {
	Problems []Problem `json:"problems"`
}

type Problem struct {
	ProblemId         string   `json:"problem_id"`
	ProblemName       string   `json:"problem_name"`
	ProblemDifficulty string   `json:"problem_difficulty"`
	ProblemTags       []string `json:"problem_tags"`
	ProblemUrl        string   `json:"problem_url"`
}

type CFProblemDetail struct {
	ContestID int      `json:"contestId"`
	Index     string   `json:"index"`
	Name      string   `json:"name"`
	Type      string   `json:"type"`
	Rating    int      `json:"rating"`
	Tags      []string `json:"tags"`
}

type CFProblemsetResponse struct {
	Status  string `json:"status"`
	Comment string `json:"comment"`
	Result  struct {
		Problems []CFProblemDetail `json:"problems"`
	} `json:"result"`
}

func fetchAttemptedByHandle(ctx context.Context, handle string, attemptedIDs, attemptedNames map[string]bool) {
	if strings.TrimSpace(handle) == "" {
		return
	}
	statusURL := fmt.Sprintf("https://codeforces.com/api/user.status?handle=%s", url.QueryEscape(handle))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, statusURL, nil)
	if err != nil {
		return
	}
	httpReq.Header.Set("User-Agent", "Lockout-Web/1.0 (Competitive Programming Lockout Platform)")

	resp, err := cfHTTPClient.Do(httpReq)
	if err != nil {
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return
	}

	var statusResp CFStatusResponse
	if err := json.NewDecoder(resp.Body).Decode(&statusResp); err == nil && statusResp.Status == "OK" {
		for _, sub := range statusResp.Result {
			cID := sub.Problem.ContestID
			if cID == 0 {
				cID = sub.ContestID
			}
			if cID > 0 && sub.Problem.Index != "" {
				key := fmt.Sprintf("%d%s", cID, sub.Problem.Index)
				attemptedIDs[key] = true
			}
			if name := strings.ToLower(strings.TrimSpace(sub.Problem.Name)); name != "" {
				attemptedNames[name] = true
			}
		}
	}
}

func fetchCFProblemset(ctx context.Context) ([]CFProblemDetail, error) {
	cfReq, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://codeforces.com/api/problemset.problems", nil)
	if err != nil {
		return nil, err
	}
	cfReq.Header.Set("User-Agent", "Lockout-Web/1.0 (Competitive Programming Lockout Platform)")

	cfResp, err := cfHTTPClient.Do(cfReq)
	if err != nil {
		return nil, err
	}
	defer cfResp.Body.Close()

	if cfResp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Codeforces API returned status %d", cfResp.StatusCode)
	}

	var allProblems CFProblemsetResponse
	if err := json.NewDecoder(cfResp.Body).Decode(&allProblems); err != nil || allProblems.Status != "OK" {
		return nil, fmt.Errorf("failed to parse Codeforces problemset")
	}
	return allProblems.Result.Problems, nil
}

// PickFairMatchProblems picks tiered Codeforces problems that neither player has attempted
// (checking both problem ID and problem name for Div.1/Div.2 twins) and excluding interactive problems.
func PickFairMatchProblems(ctx context.Context, cfHandle1, cfHandle2 string, startScore, numProblems int) ([]ws.MatchProblem, error) {
	if startScore < 800 {
		startScore = 800
	}
	if numProblems <= 0 {
		numProblems = 5
	}
	if numProblems > 10 {
		numProblems = 10
	}

	attemptedIDs := make(map[string]bool)
	attemptedNames := make(map[string]bool)
	fetchAttemptedByHandle(ctx, cfHandle1, attemptedIDs, attemptedNames)
	fetchAttemptedByHandle(ctx, cfHandle2, attemptedIDs, attemptedNames)

	problemsList, err := fetchCFProblemset(ctx)
	if err != nil {
		return nil, err
	}

	maxScore := startScore + (numProblems-1)*100
	if maxScore < startScore+400 {
		maxScore = startScore + 400
	}
	if maxScore > 3500 {
		maxScore = 3500
	}

	ratingToProblems := make(map[int][]CFProblemDetail)
	var allEligible []CFProblemDetail

	for _, p := range problemsList {
		if p.ContestID <= 0 || p.Index == "" || p.Rating < startScore || p.Rating > maxScore {
			continue
		}

		isInteractive := false
		for _, tag := range p.Tags {
			if strings.EqualFold(tag, "interactive") {
				isInteractive = true
				break
			}
		}
		if isInteractive {
			continue
		}

		key := fmt.Sprintf("%d%s", p.ContestID, p.Index)
		normName := strings.ToLower(strings.TrimSpace(p.Name))
		if attemptedIDs[key] || (normName != "" && attemptedNames[normName]) {
			continue
		}

		ratingToProblems[p.Rating] = append(ratingToProblems[p.Rating], p)
		allEligible = append(allEligible, p)
	}

	if len(allEligible) == 0 {
		return nil, fmt.Errorf("no unsolved problems found in rating range %d-%d", startScore, maxScore)
	}

	rGen := rand.New(rand.NewSource(time.Now().UnixNano()))
	selectedKeys := make(map[string]bool)
	selectedNames := make(map[string]bool)
	var picked []CFProblemDetail

	for i := 0; i < numProblems; i++ {
		targetRating := startScore + (i * 100)
		if targetRating > maxScore {
			targetRating = maxScore
		}

		pool := ratingToProblems[targetRating]
		if len(pool) > 0 {
			rGen.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
			for _, p := range pool {
				key := fmt.Sprintf("%d%s", p.ContestID, p.Index)
				normName := strings.ToLower(strings.TrimSpace(p.Name))
				if !selectedKeys[key] && !selectedNames[normName] {
					selectedKeys[key] = true
					if normName != "" {
						selectedNames[normName] = true
					}
					picked = append(picked, p)
					break
				}
			}
		}
	}

	if len(picked) < numProblems {
		rGen.Shuffle(len(allEligible), func(a, b int) { allEligible[a], allEligible[b] = allEligible[b], allEligible[a] })
		for _, p := range allEligible {
			key := fmt.Sprintf("%d%s", p.ContestID, p.Index)
			normName := strings.ToLower(strings.TrimSpace(p.Name))
			if !selectedKeys[key] && !selectedNames[normName] {
				selectedKeys[key] = true
				if normName != "" {
					selectedNames[normName] = true
				}
				picked = append(picked, p)
				if len(picked) == numProblems {
					break
				}
			}
		}
	}

	sort.Slice(picked, func(i, j int) bool {
		return picked[i].Rating < picked[j].Rating
	})

	result := make([]ws.MatchProblem, 0, len(picked))
	for i, p := range picked {
		result = append(result, ws.MatchProblem{
			ID:        fmt.Sprintf("%d%s", p.ContestID, p.Index),
			Name:      p.Name,
			Rating:    p.Rating,
			Points:    (i + 1) * 100,
			ClaimedBy: nil,
			ClaimedAt: nil,
		})
	}
	return result, nil
}

func (h *AuthHandler) HandleProblemPicker(w http.ResponseWriter, r *http.Request) {
	if _, _, err := authenticateRequest(r, h.sessionStore); err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	var req ProblemPickerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid request", http.StatusBadRequest)
		return
	}

	player1Cf := strings.TrimSpace(req.ChallengerUsername)
	player2Cf := strings.TrimSpace(req.OpponentUsername)

	if player1Cf == "" && req.ChallengerId != "" {
		if id, err := strconv.Atoi(req.ChallengerId); err == nil {
			if u, err := h.userStore.GetUserByID(r.Context(), id); err == nil && u != nil {
				player1Cf = u.CodeforcesHandle
			}
		}
	}
	if player2Cf == "" && req.OpponentId != "" {
		if id, err := strconv.Atoi(req.OpponentId); err == nil {
			if u, err := h.userStore.GetUserByID(r.Context(), id); err == nil && u != nil {
				player2Cf = u.CodeforcesHandle
			}
		}
	}

	if player1Cf != "" {
		if u, err := h.userStore.GetUserByUsername(r.Context(), player1Cf); err == nil && u != nil && u.CodeforcesHandle != "" {
			player1Cf = u.CodeforcesHandle
		}
	}
	if player2Cf != "" {
		if u, err := h.userStore.GetUserByUsername(r.Context(), player2Cf); err == nil && u != nil && u.CodeforcesHandle != "" {
			player2Cf = u.CodeforcesHandle
		}
	}

	numProblems := req.NumProblems
	if numProblems <= 0 {
		numProblems = 5
	}
	if req.Tiebreaker {
		numProblems++
	}

	picked, err := PickFairMatchProblems(r.Context(), player1Cf, player2Cf, req.StartScore, numProblems)
	if err != nil {
		writeJSONError(w, err.Error(), http.StatusBadGateway)
		return
	}

	responseProblems := make([]Problem, 0, len(picked))
	for _, p := range picked {
		contestID, index := splitCFProblemID(p.ID)
		responseProblems = append(responseProblems, Problem{
			ProblemId:         p.ID,
			ProblemName:       p.Name,
			ProblemDifficulty: strconv.Itoa(p.Rating),
			ProblemTags:       []string{},
			ProblemUrl:        fmt.Sprintf("https://codeforces.com/problemset/problem/%s/%s", contestID, index),
		})
	}

	writeJSON(w, http.StatusOK, ProblemPickerResponse{
		Problems: responseProblems,
	})
}

func splitCFProblemID(id string) (string, string) {
	i := 0
	for i < len(id) && id[i] >= '0' && id[i] <= '9' {
		i++
	}
	if i == 0 || i >= len(id) {
		return id, ""
	}
	return id[:i], id[i:]
}
