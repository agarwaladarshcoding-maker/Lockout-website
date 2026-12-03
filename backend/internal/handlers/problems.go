package handlers

import (
	"fmt"
	"math/rand"
	"time"

	"lockout-backend/internal/ws"
)

type CatalogProblem struct {
	ID     string
	Name   string
	Rating int
}

var CFProblemCatalog = map[int][]CatalogProblem{
	800: {
		{ID: "1850A", Name: "To My Critics", Rating: 800},
		{ID: "1915A", Name: "Odd One Out", Rating: 800},
		{ID: "1791A", Name: "Codeforces Checking", Rating: 800},
		{ID: "1742A", Name: "Sum", Rating: 800},
		{ID: "1703A", Name: "YES or YES?", Rating: 800},
		{ID: "1692A", Name: "Marathon", Rating: 800},
		{ID: "1676A", Name: "Lucky?", Rating: 800},
	},
	900: {
		{ID: "1850B", Name: "Ten Words of Wisdom", Rating: 900},
		{ID: "1878A", Name: "How Much Does Daytona Cost?", Rating: 900},
		{ID: "1850C", Name: "Word on the Paper", Rating: 900},
		{ID: "1607B", Name: "Odd Grasshopper", Rating: 900},
		{ID: "1669B", Name: "Triple", Rating: 900},
	},
	1000: {
		{ID: "1850D", Name: "Balanced Round", Rating: 1000},
		{ID: "1791D", Name: "Distinct Split", Rating: 1000},
		{ID: "1742C", Name: "Stripes", Rating: 1000},
		{ID: "1692D", Name: "The Clock", Rating: 1000},
		{ID: "1676D", Name: "X-Sum", Rating: 1000},
	},
	1100: {
		{ID: "1829D", Name: "Gold Rush", Rating: 1100},
		{ID: "1790C", Name: "Premutation", Rating: 1100},
		{ID: "1703D", Name: "Double Strings", Rating: 1100},
		{ID: "1669F", Name: "Eating Candies", Rating: 1100},
	},
	1200: {
		{ID: "1850E", Name: "Cardboard for Pictures", Rating: 1200},
		{ID: "1742E", Name: "Scanza", Rating: 1200},
		{ID: "1791E", Name: "Negatives and Positives", Rating: 1200},
		{ID: "1692E", Name: "Binary Deque", Rating: 1200},
	},
	1300: {
		{ID: "1846D", Name: "Rudolph and Christmas Tree", Rating: 1300},
		{ID: "1807G1", Name: "Subsequence Addition (Easy)", Rating: 1300},
		{ID: "1744D", Name: "Divisibility by 2^n", Rating: 1300},
		{ID: "1676F", Name: "Longest Strike", Rating: 1300},
	},
	1400: {
		{ID: "1857D", Name: "Strong Vertices", Rating: 1400},
		{ID: "1791F", Name: "Range Update Point Query", Rating: 1400},
		{ID: "1676G", Name: "White-Black Balanced Subtrees", Rating: 1400},
		{ID: "1520E", Name: "Arranging The Sheep", Rating: 1400},
	},
	1500: {
		{ID: "1850G", Name: "The Morning Star", Rating: 1500},
		{ID: "1742F", Name: "Smaller", Rating: 1500},
		{ID: "1692G", Name: "2^Sort", Rating: 1500},
		{ID: "1551C", Name: "Interesting Story", Rating: 1500},
	},
	1600: {
		{ID: "1850H", Name: "The Third Letter", Rating: 1600},
		{ID: "1807G2", Name: "Subsequence Addition (Hard)", Rating: 1600},
		{ID: "1772D", Name: "Absolute Sorting", Rating: 1600},
		{ID: "1619D", Name: "Robot on the Board 2", Rating: 1600},
	},
	1700: {
		{ID: "1846F", Name: "Rudolph and Mimic", Rating: 1700},
		{ID: "1760F", Name: "Quests", Rating: 1700},
		{ID: "1703G", Name: "Good Key, Bad Key", Rating: 1700},
	},
	1800: {
		{ID: "1851F", Name: "Lisa and the Martians", Rating: 1800},
		{ID: "1791G2", Name: "Teleporters (Hard)", Rating: 1800},
		{ID: "1744E2", Name: "Divisible Numbers", Rating: 1800},
	},
}

func GenerateTieredProblems(startRating, numProblems int) []ws.MatchProblem {
	if startRating < 800 {
		startRating = 800
	}
	if numProblems <= 0 {
		numProblems = 5
	}
	if numProblems > 10 {
		numProblems = 10
	}

	r := rand.New(rand.NewSource(time.Now().UnixNano()))
	usedIDs := make(map[string]bool)
	var result []ws.MatchProblem

	for i := 0; i < numProblems; i++ {
		targetRating := startRating + (i * 100)
		points := (i + 1) * 100

		// Find nearest available tier in catalog
		tier := (targetRating / 100) * 100
		if tier < 800 {
			tier = 800
		}
		if tier > 1800 {
			tier = 1800
		}

		pool := CFProblemCatalog[tier]
		var chosen *CatalogProblem

		if len(pool) > 0 {
			perm := r.Perm(len(pool))
			for _, idx := range perm {
				cand := pool[idx]
				if !usedIDs[cand.ID] {
					chosen = &cand
					break
				}
			}
		}

		if chosen != nil {
			usedIDs[chosen.ID] = true
			result = append(result, ws.MatchProblem{
				ID:        chosen.ID,
				Name:      chosen.Name,
				Rating:    targetRating,
				Points:    points,
				ClaimedBy: nil,
				ClaimedAt: nil,
			})
		} else {
			// Fallback generic problem
			pID := fmt.Sprintf("CF-%d%c", targetRating, 'A'+i)
			result = append(result, ws.MatchProblem{
				ID:        pID,
				Name:      fmt.Sprintf("Problem %d (%d)", i+1, targetRating),
				Rating:    targetRating,
				Points:    points,
				ClaimedBy: nil,
				ClaimedAt: nil,
			})
		}
	}

	return result
}
