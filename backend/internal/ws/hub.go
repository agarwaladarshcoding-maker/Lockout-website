package ws

import (
	"sync"
	"time"

	"lockout-backend/internal/database"
)

type Hub struct {
	mu    sync.RWMutex
	rooms map[int]*Room
}

func NewHub() *Hub {
	return &Hub{
		rooms: make(map[int]*Room),
	}
}

// GetOrCreateRoom retrieves an existing active match room or initializes and spins up a new room event loop.
func (h *Hub) GetOrCreateRoom(
	matchID int,
	durationMinutes int,
	startedAt time.Time,
	problems []MatchProblem,
	playerUsernames []string,
	playerIDs []int,
	userStore database.UserStore,
	sessionStore database.SessionStore,
) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()

	if room, exists := h.rooms[matchID]; exists {
		return room
	}

	room := NewRoom(matchID, h, durationMinutes, startedAt, problems, playerUsernames, playerIDs, userStore, sessionStore)
	h.rooms[matchID] = room
	go room.Run()
	return room
}

// GetRoom retrieves an active room if it exists.
func (h *Hub) GetRoom(matchID int) (*Room, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	room, exists := h.rooms[matchID]
	return room, exists
}

// RemoveRoom removes a finished room from the registry.
func (h *Hub) RemoveRoom(matchID int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.rooms, matchID)
}
