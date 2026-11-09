package handlers

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"lockout-backend/internal/database"
	"lockout-backend/internal/ws"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		// Allow local development frontend (localhost:3000)
		return true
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
	// 1. Extract Match ID from URL path
	path := strings.TrimPrefix(r.URL.Path, "/ws/matches/")
	path = strings.TrimSuffix(path, "/")
	matchID, err := strconv.Atoi(path)
	if err != nil || matchID <= 0 {
		http.Error(w, "Invalid match ID", http.StatusBadRequest)
		return
	}

	// 2. Authenticate user from session cookie
	cookie, err := r.Cookie("session_id")
	if err != nil {
		http.Error(w, "Unauthorized: missing session cookie", http.StatusUnauthorized)
		return
	}

	userID, err := wsh.sessionStore.GetUserID(r.Context(), cookie.Value)
	if err != nil {
		http.Error(w, "Unauthorized: session expired", http.StatusUnauthorized)
		return
	}

	user, err := wsh.userStore.GetUserByID(r.Context(), userID)
	if err != nil || user == nil {
		http.Error(w, "Unauthorized: user not found", http.StatusUnauthorized)
		return
	}

	// 3. Upgrade HTTP request to WebSocket wire
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	// 4. Retrieve or create Room in Hub
	room, exists := wsh.hub.GetRoom(matchID)
	if !exists {
		// Default 5 lockout problems if entering room directly
		defaultProblems := []ws.MatchProblem{
			{ID: "1850A", Name: "To My Critics", Rating: 800, Points: 100},
			{ID: "1850B", Name: "Ten Words of Wisdom", Rating: 900, Points: 200},
			{ID: "1850C", Name: "Word on the Paper", Rating: 1000, Points: 300},
			{ID: "1850D", Name: "Balanced Round", Rating: 1100, Points: 400},
			{ID: "1850E", Name: "Cardboard for Pictures", Rating: 1200, Points: 500},
		}
		room = wsh.hub.GetOrCreateRoom(matchID, 15, defaultProblems, []string{user.Username})
	}

	// 5. Instantiate Client and attach pumps
	client := ws.NewClient(userID, user.Username, room, conn)
	room.Register <- client

	fmt.Printf("🔌 Player '%s' (ID %d) joined Match #%d\n", user.Username, userID, matchID)

	go client.WritePump()
	go client.ReadPump()
}

