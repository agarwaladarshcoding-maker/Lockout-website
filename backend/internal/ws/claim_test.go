package ws

import (
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

type fakeCF func(*http.Request) (*http.Response, error)

func (f fakeCF) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestEarliestAcceptedWinsTheClaim(t *testing.T) {
	room := NewRoom(45, nil, 15, time.Now(), []MatchProblem{{ID: "1A", Points: 100}}, []string{"alice", "bob"}, []int{1, 2}, nil, nil)
	now := time.Now().Unix()
	old := roomCFClient.Transport
	defer func() { roomCFClient.Transport = old }()
	roomCFClient.Transport = fakeCF(func(r *http.Request) (*http.Response, error) {
		at := now + 60 // alice solves later
		if r.URL.Query().Get("handle") == "bobCF" {
			at = now + 10
		}
		body := `{"status":"OK","result":[{"id":1,"verdict":"OK","creationTimeSeconds":` + itoa(at) + `,"problem":{"contestId":1,"index":"A"}}]}`
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})

	room.verifyClaimOnCodeforces(Action{Username: "alice", CFHandle: "aliceCF", Opponent: "bob", OpponentHandle: "bobCF", ProblemID: "1A"}, room.State.EndsAt)

	got := <-room.Actions
	if got.Type != "CLAIM_VERIFIED" || got.Username != "bob" {
		t.Fatalf("expected bob to get the problem, got %s for %q", got.Type, got.Username)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }
