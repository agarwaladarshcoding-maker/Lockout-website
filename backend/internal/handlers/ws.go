package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"lockout-backend/internal/database"
	"lockout-backend/internal/ws"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return IsOriginAllowed(r.Header.Get("Origin"))
	},
}

type WSHandler struct {
	hub          *ws.Hub
	userStore    database.UserStore
	sessionStore database.SessionStore
}

func NewWSHandler(hub *ws.Hub, userStore database.UserStore, sessionStore database.SessionStore) *WSHandler {
	return &WSHandler{
		hub:          hub,
		userStore:    userStore,
		sessionStore: sessionStore,
	}
}

// GET /ws/matches/{id} - Upgrades HTTP connection to live real-time match room
func (wsh *WSHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/ws/matches/")
	path = strings.TrimSuffix(path, "/")
	matchID, err := strconv.Atoi(path)
	if err != nil || matchID <= 0 {
		writeJSONError(w, "Invalid match ID", http.StatusBadRequest)
		return
	}

	token := extractSessionToken(r, true)
	if token == "" {
		writeJSONError(w, "Unauthorized: missing session token", http.StatusUnauthorized)
		return
	}

	userID, err := wsh.sessionStore.GetUserID(r.Context(), token)
	if err != nil {
		writeJSONError(w, "Unauthorized: session expired", http.StatusUnauthorized)
		return
	}

	user, err := wsh.userStore.GetUserByID(r.Context(), userID)
	if err != nil || user == nil {
		writeJSONError(w, "Unauthorized: user not found", http.StatusUnauthorized)
		return
	}

	match, err := wsh.userStore.GetMatchByID(r.Context(), matchID)
	if err != nil || match == nil {
		writeJSONError(w, "Match not found", http.StatusNotFound)
		return
	}

	players, err := wsh.userStore.GetMatchPlayers(r.Context(), matchID)
	if err != nil {
		writeJSONError(w, "Failed to verify match participants", http.StatusInternalServerError)
		return
	}

	isParticipant := false
	var playerUsernames []string
	var playerIDs []int
	for _, p := range players {
		if p.UserID == userID {
			isParticipant = true
		}
		playerIDs = append(playerIDs, p.UserID)
		if u, err := wsh.userStore.GetUserByID(r.Context(), p.UserID); err == nil && u != nil {
			playerUsernames = append(playerUsernames, u.Username)
		}
	}

	if !isParticipant {
		writeJSONError(w, "Forbidden: you are not a participant in this match", http.StatusForbidden)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	// If match already finished and no active room remains in memory, send final snapshot and close cleanly
	room, exists := wsh.hub.GetRoom(matchID)
	if !exists && match.Status != "in_progress" {
		scores := make(map[string]int)
		playerMap := make(map[string]map[string]string)
		var winner *string
		for _, p := range players {
			if u, err := wsh.userStore.GetUserByID(r.Context(), p.UserID); err == nil && u != nil {
				scores[u.Username] = p.Score
				playerMap[u.Username] = map[string]string{"status": "disconnected"}
				if p.IsWinner {
					wName := u.Username
					winner = &wName
				}
			}
		}
		var matchProblems []ws.MatchProblem
		if rawProblems, err := wsh.sessionStore.GetMatchProblems(r.Context(), matchID); err == nil && len(rawProblems) > 0 {
			_ = json.Unmarshal(rawProblems, &matchProblems)
		}
		snapshot := ws.MatchState{
			Type:                 "MATCH_STATE",
			MatchID:              matchID,
			Status:               match.Status,
			EndsAt:               match.StartedAt.Add(time.Duration(match.DurationMinutes) * time.Minute).Unix(),
			TimeRemainingSeconds: 0,
			Problems:             matchProblems,
			Scores:               scores,
			Players:              playerMap,
			Winner:               winner,
		}
		if payload, err := json.Marshal(snapshot); err == nil {
			_ = conn.WriteMessage(websocket.TextMessage, payload)
		}
		_ = conn.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, "match ended"))
		conn.Close()
		return
	}

	if !exists {
		duration := 15
		startRating := 800
		numProblems := 5
		if match.DurationMinutes > 0 {
			duration = match.DurationMinutes
		}
		if match.StartingRating > 0 {
			startRating = match.StartingRating
		}
		if match.NumberOfProblems > 0 {
			numProblems = match.NumberOfProblems
		}

		var matchProblems []ws.MatchProblem
		if rawProblems, err := wsh.sessionStore.GetMatchProblems(r.Context(), matchID); err == nil && len(rawProblems) > 0 {
			_ = json.Unmarshal(rawProblems, &matchProblems)
		}
		if len(matchProblems) == 0 {
			matchProblems = GenerateTieredProblems(startRating, numProblems)
			if probJSON, err := json.Marshal(matchProblems); err == nil {
				_ = wsh.sessionStore.StoreMatchProblems(r.Context(), matchID, probJSON, 24*time.Hour)
			}
		}

		room = wsh.hub.GetOrCreateRoom(
			matchID,
			duration,
			match.StartedAt,
			matchProblems,
			playerUsernames,
			playerIDs,
			wsh.userStore,
			wsh.sessionStore,
		)
	}

	client := ws.NewClient(userID, user.Username, user.CodeforcesHandle, room, conn)
	select {
	case room.Register <- client:
	case <-room.Done():
		conn.Close()
		return
	}

	fmt.Printf("🔌 Player '%s' (ID %d) joined Match #%d\n", user.Username, userID, matchID)

	go client.WritePump()
	go client.ReadPump()
}
