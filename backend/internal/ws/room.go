package ws

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
)

type Action struct {
	Type           string
	UserID         int
	Username       string
	ProblemID      string
	SubmissionID   int64
	SubmissionTime int64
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

type Room struct {
	MatchID    int
	hub        *Hub
	clients    map[*Client]bool
	players    map[int]*Client // Ensures only 1 active device per userID ("Kick Old Device")
	Register   chan *Client
	Unregister chan *Client
	Broadcast  chan []byte
	Actions    chan Action
	State      *MatchState
	ctx        context.Context
	cancel     context.CancelFunc
}

func NewRoom(matchID int, hub *Hub, durationMinutes int, problems []MatchProblem, playerUsernames []string) *Room {
	ctx, cancel := context.WithCancel(context.Background())

	if durationMinutes <= 0 {
		durationMinutes = 15
	}
	endsAt := time.Now().Add(time.Duration(durationMinutes) * time.Minute).Unix()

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
		TimeRemainingSeconds: durationMinutes * 60,
		Problems:             problems,
		Scores:               scores,
		Players:              players,
	}

	return &Room{
		MatchID:    matchID,
		hub:        hub,
		clients:    make(map[*Client]bool),
		players:    make(map[int]*Client),
		Register:   make(chan *Client),
		Unregister: make(chan *Client),
		Broadcast:  make(chan []byte, 256),
		Actions:    make(chan Action, 64),
		State:      state,
		ctx:        ctx,
		cancel:     cancel,
	}
}

// Run is the single-threaded actor event-loop.
// NO mutexes needed for MatchState because only Run modifies it!
func (r *Room) Run() {
	ticker := time.NewTicker(1 * time.Second)
	defer func() {
		ticker.Stop()
		r.hub.RemoveRoom(r.MatchID)
	}()

	for {
		select {
		case client := <-r.Register:
			// 1. Multi-Device Takeover ("Kick Old Device")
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

			// Mark player as connected in scoreboard
			if _, exists := r.State.Players[client.Username]; exists {
				r.State.Players[client.Username]["status"] = "connected"
			}

			// Send full current board to the connecting player immediately
			if stateBytes, err := json.Marshal(r.State); err == nil {
				select {
				case client.Send <- stateBytes:
				default:
				}
			}

			// Broadcast updated connection status to both players
			r.broadcastState()

		case client := <-r.Unregister:
			if _, ok := r.clients[client]; ok {
				delete(r.clients, client)
				close(client.Send)

				// Only mark offline if this was the current active client for the user
				if currentClient, exists := r.players[client.UserID]; exists && currentClient == client {
					delete(r.players, client.UserID)
					if _, exists := r.State.Players[client.Username]; exists {
						r.State.Players[client.Username]["status"] = "disconnected"
					}
					r.broadcastState()
				}
			}

		case action := <-r.Actions:
			if r.State.Status != "in_progress" {
				continue
			}

			if action.Type == "CLAIM" {
				r.handleSolveClaim(action)
			}

		case <-ticker.C:
			if r.State.Status != "in_progress" {
				continue
			}

			r.State.TimeRemainingSeconds--

			// Clock hit 0:00 -> finish match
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

// Processes solve claims and awards points to the fastest solver
func (r *Room) handleSolveClaim(action Action) {
	for i, problem := range r.State.Problems {
		if problem.ID == action.ProblemID {
			// If already claimed by either player, ignore claim!
			if problem.ClaimedBy != nil {
				return
			}

			// Award problem to this player!
			claimedAtStr := time.Now().Format("15:04:05")
			r.State.Problems[i].ClaimedBy = &action.Username
			r.State.Problems[i].ClaimedAt = &claimedAtStr
			r.State.Scores[action.Username] += problem.Points

			// 1. Broadcast PROBLEM_SOLVED event
			solvedMsg, _ := json.Marshal(map[string]any{
				"type":         "PROBLEM_SOLVED",
				"problem_id":   problem.ID,
				"solved_by":    action.Username,
				"points":       problem.Points,
				"total_score":  r.State.Scores[action.Username],
				"claimed_time": claimedAtStr,
			})
			r.broadcastBytes(solvedMsg)

			// 2. Broadcast updated board state
			r.broadcastState()

			// Check if all problems solved or mathematical win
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
			// Player has more than half the available points -> guaranteed win!
			winner := username
			r.State.Winner = &winner
			r.finishMatch()
			return
		}
	}

	// Check if all problems have been claimed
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
	r.State.Status = "completed"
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

	if isDraw || highestScore == 0 {
		r.State.Status = "draw"
		r.State.Winner = nil
	} else {
		r.State.Winner = &winnerName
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
			// Client channel buffer is full (slow consumer) -> drop connection to protect room
			close(client.Send)
			delete(r.clients, client)
		}
	}
}

