package ws

import (
	"sync"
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

// Retrieves an existing active match room or initializes and spins up a new room event loop
func (h *Hub) GetOrCreateRoom(matchID int, durationMinutes int, problems []MatchProblem, playerUsernames []string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()

	if room, exists := h.rooms[matchID]; exists {
		return room
	}

	room := NewRoom(matchID, h, durationMinutes, problems, playerUsernames)
	h.rooms[matchID] = room
	go room.Run() // Spawns single-threaded actor event-loop
	return room
}

// Retrieves an active room if it exists
func (h *Hub) GetRoom(matchID int) (*Room, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	room, exists := h.rooms[matchID]
	return room, exists
}

// Removes a finished room from the registry
func (h *Hub) RemoveRoom(matchID int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.rooms, matchID)
}

