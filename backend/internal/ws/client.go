package ws

import (
	"encoding/json"
	"log"
	"time"

	"github.com/gorilla/websocket"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10 // 54 seconds
	maxMessageSize = 512 * 1024          // 512 KB
)

// Client represents a single connected player in a match
type Client struct {
	UserID   int
	Username string
	CFHandle string
	Room     *Room
	Conn     *websocket.Conn
	Send     chan []byte
}

func NewClient(userID int, username, cfHandle string, room *Room, conn *websocket.Conn) *Client {
	return &Client{
		UserID:   userID,
		Username: username,
		CFHandle: cfHandle,
		Room:     room,
		Conn:     conn,
		Send:     make(chan []byte, 256),
	}
}

// Inbound claim payload sent from player's browser
type ClaimPayload struct {
	Type           string `json:"type"` // "CLAIM_SUBMISSION"
	ProblemID      string `json:"problem_id"`
	SubmissionID   int64  `json:"submission_id"`
	SubmissionTime int64  `json:"submission_time"`
}

// ReadPump listens for incoming messages from the browser wire
func (c *Client) ReadPump() {
	defer func() {
		select {
		case c.Room.Unregister <- c:
		case <-c.Room.Done():
		}
		c.Conn.Close()
	}()

	c.Conn.SetReadLimit(maxMessageSize)
	_ = c.Conn.SetReadDeadline(time.Now().Add(pongWait))

	// When Pong arrives, extend deadline by another 60 seconds
	c.Conn.SetPongHandler(func(string) error {
		_ = c.Conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, message, err := c.Conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("WebSocket client error (%s): %v", c.Username, err)
			}
			break
		}

		var claim ClaimPayload
		if err := json.Unmarshal(message, &claim); err == nil && claim.Type == "CLAIM_SUBMISSION" {
			action := Action{
				Type:           "CLAIM",
				UserID:         c.UserID,
				Username:       c.Username,
				CFHandle:       c.CFHandle,
				ProblemID:      claim.ProblemID,
				SubmissionID:   claim.SubmissionID,
				SubmissionTime: claim.SubmissionTime,
				Client:         c,
			}
			select {
			case c.Room.Actions <- action:
			case <-c.Room.Done():
				return
			}
		}
	}
}

// WritePump reads messages from c.Send and writes them onto the WebSocket wire
func (c *Client) WritePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.Conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.Send:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				// Room closed channel -> send close frame and exit
				_ = c.Conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			w, err := c.Conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}
			_, _ = w.Write(message)

			// Flush queued messages to avoid frame fragmentation
			n := len(c.Send)
			for i := 0; i < n; i++ {
				_, _ = w.Write([]byte{'\n'})
				_, _ = w.Write(<-c.Send)
			}

			if err := w.Close(); err != nil {
				return
			}

		case <-ticker.C:
			// Ping the client to check if TCP connection is still alive
			_ = c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
