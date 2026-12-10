package ws

import (
	"testing"
	"time"
)

func TestSplitProblemID(t *testing.T) {
	cases := []struct {
		id      string
		contest int
		index   string
		ok      bool
	}{
		{"1A", 1, "A", true},
		{"1807G1", 1807, "G1", true},
		{"1791G2", 1791, "G2", true},
		{"1744E2", 1744, "E2", true},
		{"", 0, "", false},
		{"ABC", 0, "", false},
		{"1234", 0, "", false},
	}

	for _, tc := range cases {
		c, idx, ok := splitProblemID(tc.id)
		if ok != tc.ok || c != tc.contest || idx != tc.index {
			t.Fatalf("splitProblemID(%q) = (%d, %q, %v), want (%d, %q, %v)",
				tc.id, c, idx, ok, tc.contest, tc.index, tc.ok)
		}
	}
}

func TestRoomAwardSolveAndWinCondition(t *testing.T) {
	problems := []MatchProblem{
		{ID: "1A", Name: "Theatre Square", Rating: 1000, Points: 100},
		{ID: "2A", Name: "Winner", Rating: 1500, Points: 200},
		{ID: "3A", Name: "King", Rating: 1600, Points: 300},
	}
	room := NewRoom(42, nil, 15, time.Now(), problems, []string{"alice", "bob"}, []int{1, 2}, nil, nil)

	// Alice claims 3A (300 pts)
	room.awardSolveClaim(Action{Username: "alice", ProblemID: "3A"})
	if room.State.Scores["alice"] != 300 {
		t.Fatalf("expected alice score 300, got %d", room.State.Scores["alice"])
	}
	if room.State.Status != "in_progress" {
		t.Fatalf("expected match still in_progress at 300/600 pts, got %s", room.State.Status)
	}

	// Bob tries to claim already-claimed 3A -> must be ignored (locked out)
	room.awardSolveClaim(Action{Username: "bob", ProblemID: "3A"})
	if room.State.Scores["bob"] != 0 {
		t.Fatalf("expected bob score 0 after trying locked problem, got %d", room.State.Scores["bob"])
	}

	// Alice claims 1A (100 pts -> total 400 > 600/2) -> mathematical victory
	room.awardSolveClaim(Action{Username: "alice", ProblemID: "1A"})
	if room.State.Status != "completed" {
		t.Fatalf("expected match completed, got %s", room.State.Status)
	}
	if room.State.Winner == nil || *room.State.Winner != "alice" {
		t.Fatalf("expected winner alice, got %v", room.State.Winner)
	}
}

func TestRoomDrawCondition(t *testing.T) {
	problems := []MatchProblem{
		{ID: "1A", Name: "P1", Rating: 800, Points: 100},
		{ID: "2A", Name: "P2", Rating: 900, Points: 100},
	}
	room := NewRoom(43, nil, 15, time.Now(), problems, []string{"alice", "bob"}, []int{1, 2}, nil, nil)

	room.awardSolveClaim(Action{Username: "alice", ProblemID: "1A"})
	room.awardSolveClaim(Action{Username: "bob", ProblemID: "2A"})

	if room.State.Status != "draw" {
		t.Fatalf("expected draw when both players tie at 100, got %s", room.State.Status)
	}
	if room.State.Winner != nil {
		t.Fatalf("expected nil winner on draw, got %v", *room.State.Winner)
	}
}

func TestRoomTiebreaker(t *testing.T) {
	problems := []MatchProblem{
		{ID: "1A", Points: 100},
		{ID: "2A", Points: 100},
		{ID: "3A", Points: 300, Tiebreaker: true},
	}
	room := NewRoom(44, nil, 15, time.Now(), problems, []string{"alice", "bob"}, []int{1, 2}, nil, nil)
	if len(room.State.Problems) != 2 {
		t.Fatalf("tie-breaker must stay hidden, got %d problems", len(room.State.Problems))
	}

	room.awardSolveClaim(Action{Username: "alice", ProblemID: "1A"})
	room.awardSolveClaim(Action{Username: "bob", ProblemID: "2A"})
	if room.State.Status != "in_progress" || len(room.State.Problems) != 3 {
		t.Fatalf("expected sudden death, got %s with %d problems", room.State.Status, len(room.State.Problems))
	}

	room.awardSolveClaim(Action{Username: "bob", ProblemID: "3A"})
	if room.State.Winner == nil || *room.State.Winner != "bob" {
		t.Fatalf("expected bob to win the tie-breaker, got %v", room.State.Winner)
	}
}
