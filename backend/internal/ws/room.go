package ws

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"lockout-backend/internal/database"
)

type Action struct {
	Type           string
	UserID         int
	Username       string
	CFHandle       string
	ProblemID      string
	SubmissionID   int64
	SubmissionTime int64
	Reason         string
	Client         *Client
}

type MatchProblem struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Rating    int     `json:"rating"`
	Points    int     `json:"points"`
	ClaimedBy *string `json:"claimed_by"`
	ClaimedAt *string `json:"claimed_at"`
}

type MatchState struct {
	Type                 string                       `json:"type"` // "MATCH_STATE"
	MatchID              int                          `json:"match_id"`
	Status               string                       `json:"status"` // "in_progress", "completed", "draw"
	EndsAt               int64                        `json:"ends_at"`
	TimeRemainingSeconds int                          `json:"time_remaining_seconds"`
	Problems             []MatchProblem               `json:"problems"`
	Scores               map[string]int               `json:"scores"`
	Players              map[string]map[string]string `json:"players"` // username -> { "status": "connected" }
	Winner               *string                      `json:"winner,omitempty"`
}

type cfSubmissionCheck struct {
	Status  string `json:"status"`
	Comment string `json:"comment"`
	Result  []struct {
		ID        int64 `json:"id"`
		ContestID int   `json:"contestId"`
		Problem   struct {
			ContestID int    `json:"contestId"`
			Index     string `json:"index"`
		} `json:"problem"`
		Verdict             string `json:"verdict"`
		CreationTimeSeconds int64  `json:"creationTimeSeconds"`
	} `json:"result"`
}

var roomCFClient = &http.Client{Timeout: 10 * time.Second}

type Room struct {
	MatchID        int
	hub            *Hub
	userStore      database.UserStore
	sessionStore   database.SessionStore
	clients        map[*Client]bool
	players        map[int]*Client // Ensures only 1 active device per userID ("Kick Old Device")
	playerIDs      []int           // Tracks player IDs involved in this match for cleanup
	pendingVerify  map[string]bool // Keyed by "userID:problemID" while CF check is in-flight
	matchStartedAt int64
	Register       chan *Client
	Unregister     chan *Client
	Broadcast      chan []byte
	Actions        chan Action
	State          *MatchState
	ctx            context.Context
	cancel         context.CancelFunc
}

func NewRoom(
	matchID int,
	hub *Hub,
	durationMinutes int,
	startedAt time.Time,
	problems []MatchProblem,
	playerUsernames []string,
	playerIDs []int,
	userStore database.UserStore,
	sessionStore database.SessionStore,
) *Room {
	ctx, cancel := context.WithCancel(context.Background())

	if durationMinutes <= 0 {
		durationMinutes = 15
	}
	if startedAt.IsZero() {
		startedAt = time.Now()
	}

	endsAt := startedAt.Add(time.Duration(durationMinutes) * time.Minute).Unix()
	remaining := int(endsAt - time.Now().Unix())
	if remaining < 0 {
		remaining = 0
	}

	scores := make(map[string]int)
	players := make(map[string]map[string]string)
	for _, username := range playerUsernames {
		scores[username] = 0
		players[username] = map[string]string{"status": "disconnected"}
	}

	state := &MatchState{
		Type:                 "MATCH_STATE",
		MatchID:              matchID,
		Status:               "in_progress",
		EndsAt:               endsAt,
		TimeRemainingSeconds: remaining,
		Problems:             problems,
		Scores:               scores,
		Players:              players,
	}

	return &Room{
		MatchID:        matchID,
		hub:            hub,
		userStore:      userStore,
		sessionStore:   sessionStore,
		clients:        make(map[*Client]bool),
		players:        make(map[int]*Client),
		playerIDs:      playerIDs,
		pendingVerify:  make(map[string]bool),
		matchStartedAt: startedAt.Unix(),
		Register:       make(chan *Client),
		Unregister:     make(chan *Client),
		Broadcast:      make(chan []byte, 256),
		Actions:        make(chan Action, 64),
		State:          state,
		ctx:            ctx,
		cancel:         cancel,
	}
}

// Done returns a channel that is closed when the room actor exits.
func (r *Room) Done() <-chan struct{} {
	return r.ctx.Done()
}

func (r *Room) syncRemainingSeconds() {
	if r.State.Status != "in_progress" {
		r.State.TimeRemainingSeconds = 0
		return
	}
	rem := int(r.State.EndsAt - time.Now().Unix())
	if rem < 0 {
		rem = 0
	}
	r.State.TimeRemainingSeconds = rem
}

// Run is the single-threaded actor event-loop.
func (r *Room) Run() {
	ticker := time.NewTicker(1 * time.Second)
	defer func() {
		ticker.Stop()
		for client := range r.clients {
			close(client.Send)
			delete(r.clients, client)
		}
		if r.hub != nil {
			r.hub.RemoveRoom(r.MatchID)
		}
	}()

	for {
		select {
		case client := <-r.Register:
			if oldClient, exists := r.players[client.UserID]; exists {
				displacedMsg, _ := json.Marshal(map[string]string{
					"type":    "DISPLACED",
					"message": "Match active on another device.",
				})
				select {
				case oldClient.Send <- displacedMsg:
				default:
				}
				close(oldClient.Send)
				delete(r.clients, oldClient)
			}

			r.players[client.UserID] = client
			r.clients[client] = true

			if _, exists := r.State.Players[client.Username]; !exists {
				r.State.Players[client.Username] = map[string]string{"status": "connected"}
			} else {
				r.State.Players[client.Username]["status"] = "connected"
			}
			if _, exists := r.State.Scores[client.Username]; !exists {
				r.State.Scores[client.Username] = 0
			}

			hasPlayerID := false
			for _, pid := range r.playerIDs {
				if pid == client.UserID {
					hasPlayerID = true
					break
				}
			}
			if !hasPlayerID {
				r.playerIDs = append(r.playerIDs, client.UserID)
			}

			r.syncRemainingSeconds()
			r.broadcastState()

		case client := <-r.Unregister:
			if _, ok := r.clients[client]; ok {
				delete(r.clients, client)
				close(client.Send)

				if currentClient, exists := r.players[client.UserID]; exists && currentClient == client {
					delete(r.players, client.UserID)
					if _, exists := r.State.Players[client.Username]; exists {
						r.State.Players[client.Username]["status"] = "disconnected"
					}
					r.broadcastState()
				}
			}

		case action := <-r.Actions:
			switch action.Type {
			case "CLAIM":
				if r.State.Status != "in_progress" {
					continue
				}
				r.initiateClaimVerification(action)
			case "CLAIM_VERIFIED":
				delete(r.pendingVerify, fmt.Sprintf("%d:%s", action.UserID, action.ProblemID))
				if r.State.Status != "in_progress" {
					continue
				}
				r.awardSolveClaim(action)
			case "CLAIM_REJECTED":
				delete(r.pendingVerify, fmt.Sprintf("%d:%s", action.UserID, action.ProblemID))
				if action.Client != nil && r.clients[action.Client] {
					errMsg, _ := json.Marshal(map[string]string{
						"type":       "CLAIM_REJECTED",
						"problem_id": action.ProblemID,
						"message":    action.Reason,
					})
					select {
					case action.Client.Send <- errMsg:
					default:
					}
				}
			}

		case <-ticker.C:
			if r.State.Status != "in_progress" {
				continue
			}

			r.syncRemainingSeconds()
			if r.State.TimeRemainingSeconds <= 0 {
				r.finishMatch()
			}

		case msg := <-r.Broadcast:
			r.broadcastBytes(msg)

		case <-r.ctx.Done():
			return
		}
	}
}

func (r *Room) initiateClaimVerification(action Action) {
	var targetProblem *MatchProblem
	for i := range r.State.Problems {
		if r.State.Problems[i].ID == action.ProblemID {
			targetProblem = &r.State.Problems[i]
			break
		}
	}
	if targetProblem == nil || targetProblem.ClaimedBy != nil {
		return
	}

	if strings.TrimSpace(action.CFHandle) == "" {
		r.sendRejection(action.Client, action.ProblemID, "No verified Codeforces handle is linked to your account.")
		return
	}

	verifyKey := fmt.Sprintf("%d:%s", action.UserID, action.ProblemID)
	if r.pendingVerify[verifyKey] {
		return
	}
	r.pendingVerify[verifyKey] = true

	go r.verifyClaimOnCodeforces(action)
}

func (r *Room) sendRejection(client *Client, problemID, reason string) {
	if client == nil || !r.clients[client] {
		return
	}
	errMsg, _ := json.Marshal(map[string]string{
		"type":       "CLAIM_REJECTED",
		"problem_id": problemID,
		"message":    reason,
	})
	select {
	case client.Send <- errMsg:
	default:
	}
}

func splitProblemID(id string) (int, string, bool) {
	i := 0
	for i < len(id) && id[i] >= '0' && id[i] <= '9' {
		i++
	}
	if i == 0 || i >= len(id) {
		return 0, "", false
	}
	cid, err := strconv.Atoi(id[:i])
	if err != nil {
		return 0, "", false
	}
	return cid, id[i:], true
}

// verifyClaimOnCodeforces checks the player's recent Codeforces submissions for an Accepted (OK)
// verdict on the target problem made during the match window.
func (r *Room) verifyClaimOnCodeforces(action Action) {
	reject := func(reason string) {
		select {
		case r.Actions <- Action{
			Type:      "CLAIM_REJECTED",
			UserID:    action.UserID,
			ProblemID: action.ProblemID,
			Client:    action.Client,
			Reason:    reason,
		}:
		case <-r.ctx.Done():
		}
	}

	targetContestID, targetIndex, ok := splitProblemID(action.ProblemID)
	if !ok {
		reject("Invalid problem ID format.")
		return
	}

	cfURL := fmt.Sprintf("https://codeforces.com/api/user.status?handle=%s&from=1&count=25", url.QueryEscape(action.CFHandle))
	req, err := http.NewRequestWithContext(r.ctx, http.MethodGet, cfURL, nil)
	if err != nil {
		reject("Failed to build Codeforces verification request.")
		return
	}
	req.Header.Set("User-Agent", "Lockout-Web/1.0 (Competitive Programming Lockout Platform)")

	resp, err := roomCFClient.Do(req)
	if err != nil {
		reject("Could not reach Codeforces API. Please try again in a moment.")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		reject(fmt.Sprintf("Codeforces API returned HTTP %d. Please try again.", resp.StatusCode))
		return
	}

	var status cfSubmissionCheck
	if err := json.NewDecoder(resp.Body).Decode(&status); err != nil || status.Status != "OK" {
		reject("Failed to verify submission on Codeforces.")
		return
	}

	// Allow a tiny 5s clock skew on start and up to 180s judging grace after match end
	minTime := r.matchStartedAt - 5
	maxTime := r.State.EndsAt + 180

	for _, sub := range status.Result {
		cID := sub.Problem.ContestID
		if cID == 0 {
			cID = sub.ContestID
		}
		if cID == targetContestID &&
			strings.EqualFold(sub.Problem.Index, targetIndex) &&
			strings.EqualFold(sub.Verdict, "OK") &&
			sub.CreationTimeSeconds >= minTime &&
			sub.CreationTimeSeconds <= maxTime {
			select {
			case r.Actions <- Action{
				Type:           "CLAIM_VERIFIED",
				UserID:         action.UserID,
				Username:       action.Username,
				ProblemID:      action.ProblemID,
				SubmissionID:   sub.ID,
				SubmissionTime: sub.CreationTimeSeconds,
			}:
			case <-r.ctx.Done():
			}
			return
		}
	}

	reject(fmt.Sprintf("No Accepted (AC) submission found on %s for @%s during this match.", action.ProblemID, action.CFHandle))
}

func (r *Room) awardSolveClaim(action Action) {
	for i, problem := range r.State.Problems {
		if problem.ID == action.ProblemID {
			if problem.ClaimedBy != nil {
				return
			}

			claimedAtStr := time.Now().Format("15:04:05")
			winnerName := action.Username
			r.State.Problems[i].ClaimedBy = &winnerName
			r.State.Problems[i].ClaimedAt = &claimedAtStr
			r.State.Scores[winnerName] += problem.Points

			solvedMsg, _ := json.Marshal(map[string]any{
				"type":         "PROBLEM_SOLVED",
				"problem_id":   problem.ID,
				"solved_by":    winnerName,
				"points":       problem.Points,
				"total_score":  r.State.Scores[winnerName],
				"claimed_time": claimedAtStr,
			})
			r.broadcastBytes(solvedMsg)
			r.broadcastState()
			r.checkWinCondition()
			return
		}
	}
}

// Check if any player has mathematically locked the victory
func (r *Room) checkWinCondition() {
	totalPoints := 0
	for _, p := range r.State.Problems {
		totalPoints += p.Points
	}

	for username, score := range r.State.Scores {
		if score > totalPoints/2 {
			winner := username
			r.State.Winner = &winner
			r.finishMatch()
			return
		}
	}

	allClaimed := true
	for _, p := range r.State.Problems {
		if p.ClaimedBy == nil {
			allClaimed = false
			break
		}
	}
	if allClaimed {
		r.finishMatch()
	}
}

// Concludes the match and declares the winner
func (r *Room) finishMatch() {
	if r.State.Status == "completed" || r.State.Status == "draw" {
		return
	}

	r.State.Status = "completed"
	r.State.TimeRemainingSeconds = 0
	highestScore := -1
	winnerName := ""
	isDraw := false

	for username, score := range r.State.Scores {
		if score > highestScore {
			highestScore = score
			winnerName = username
			isDraw = false
		} else if score == highestScore && highestScore > 0 {
			isDraw = true
		}
	}

	if isDraw || highestScore <= 0 {
		r.State.Status = "draw"
		r.State.Winner = nil
	} else {
		w := winnerName
		r.State.Winner = &w
	}

	// Copy mutable state before spawning background persistence goroutines
	scoresCopy := make(map[string]int, len(r.State.Scores))
	for k, v := range r.State.Scores {
		scoresCopy[k] = v
	}
	var winnerCopy *string
	if r.State.Winner != nil {
		w := *r.State.Winner
		winnerCopy = &w
	}
	playerIDsCopy := append([]int(nil), r.playerIDs...)

	if r.userStore != nil {
		go func(mID int, w *string, sc map[string]int) {
			_ = r.userStore.UpdateMatchFinished(context.Background(), mID, w, sc)
		}(r.MatchID, winnerCopy, scoresCopy)
	}

	if r.sessionStore != nil {
		go func(pIDs []int) {
			for _, pid := range pIDs {
				_ = r.sessionStore.ClearPlayerInMatch(context.Background(), pid)
			}
		}(playerIDsCopy)
	}

	finishedMsg, _ := json.Marshal(map[string]any{
		"type":    "MATCH_FINISHED",
		"status":  r.State.Status,
		"winner":  r.State.Winner,
		"scores":  r.State.Scores,
		"message": fmt.Sprintf("Match finished! Result: %s", r.State.Status),
	})
	r.broadcastBytes(finishedMsg)
	r.broadcastState()

	// Gracefully tear down the room goroutine after clients receive the final state
	time.AfterFunc(15*time.Second, r.cancel)
}

func (r *Room) broadcastState() {
	if stateBytes, err := json.Marshal(r.State); err == nil {
		r.broadcastBytes(stateBytes)
	}
}

// Non-blocking broadcast with backpressure safety
func (r *Room) broadcastBytes(msg []byte) {
	for client := range r.clients {
		select {
		case client.Send <- msg:
		default:
			close(client.Send)
			delete(r.clients, client)
		}
	}
}
