package database

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"lockout-backend/internal/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresUserStore struct {
	pool *pgxpool.Pool // (The connection pool to PostgreSQL)
}

func NewPostgresUserStore(pool *pgxpool.Pool) *PostgresUserStore {
	return &PostgresUserStore{pool: pool}
}

type UserStore interface {
	EnsureSchema(ctx context.Context) error
	CreateUser(ctx context.Context, user *models.User) (int, error)
	GetUserByEmail(ctx context.Context, email string) (*models.User, error)
	GetUserByUsername(ctx context.Context, username string) (*models.User, error)
	GetUserByCodeforces(ctx context.Context, codeforces string) (*models.User, error)
	GetUserByID(ctx context.Context, id int) (*models.User, error)
	UpdateCodeforcesHandle(ctx context.Context, userID int, handle string) error
	UpdateOnboardingStep(ctx context.Context, userID int, step string) error
	CreateMatch(ctx context.Context, match *models.Match, challengerID, opponentID int) (int, error)
	GetMatchByID(ctx context.Context, matchID int) (*models.Match, error)
	GetMatchPlayers(ctx context.Context, matchID int) ([]models.MatchPlayer, error)
	UpdateMatchFinished(ctx context.Context, matchID int, winnerUsername *string, scores map[string]int) error
	GetMatchHistory(ctx context.Context, userID int) ([]models.MatchHistoryItem, error)
	UpdateUserProfile(ctx context.Context, userID int, fullName, email string) error
}

// EnsureSchema creates tables and indexes idempotently on startup if they do not exist.
func (pgs *PostgresUserStore) EnsureSchema(ctx context.Context) error {
	schema := `
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    codeforces_handle VARCHAR(255) UNIQUE,
    onboarding_step VARCHAR(50) DEFAULT 'LINK_CODEFORCES',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
    id SERIAL PRIMARY KEY,
    num_problems INT DEFAULT 5,
    starting_rating INT DEFAULT 800,
    duration_minutes INT NOT NULL,
    status VARCHAR(50) DEFAULT 'in_progress',
    went_to_tiebreaker BOOLEAN DEFAULT FALSE,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS match_players (
    match_id INT REFERENCES matches(id) ON DELETE CASCADE,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL,
    score INT DEFAULT 0,
    is_winner BOOLEAN DEFAULT FALSE,
    PRIMARY KEY (match_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    match_id INT REFERENCES matches(id) ON DELETE CASCADE,
    status VARCHAR(50) DEFAULT 'unread',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
`
	if _, err := pgs.pool.Exec(ctx, schema); err != nil {
		return fmt.Errorf("failed to ensure schema: %w", err)
	}
	return nil
}

func (pgs *PostgresUserStore) CreateUser(ctx context.Context, user *models.User) (int, error) {
	query := `
		INSERT INTO users (username, full_name, email, password_hash, onboarding_step)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id;
	`
	var newID int
	err := pgs.pool.QueryRow(ctx, query,
		strings.TrimSpace(user.Username),
		strings.TrimSpace(user.FullName),
		strings.ToLower(strings.TrimSpace(user.Email)),
		user.PasswordHash,
		user.OnboardingStep,
	).Scan(&newID)

	if err != nil {
		return 0, fmt.Errorf("failed to insert user: %w", err)
	}

	return newID, nil
}
func (pgs *PostgresUserStore) GetUserByEmail(ctx context.Context, email string) (*models.User, error) {
	query := `
	SELECT id, username, full_name, email, password_hash, COALESCE(codeforces_handle, ''), onboarding_step, created_at
	FROM users
	WHERE LOWER(email) = LOWER($1)
	`
	var userInfo models.User
	err := pgs.pool.QueryRow(ctx, query, strings.TrimSpace(email)).Scan(
		&userInfo.ID,
		&userInfo.Username,
		&userInfo.FullName,
		&userInfo.Email,
		&userInfo.PasswordHash,
		&userInfo.CodeforcesHandle,
		&userInfo.OnboardingStep,
		&userInfo.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to get user by email: %w", err)
	}
	return &userInfo, nil
}
func (pgs *PostgresUserStore) GetUserByID(ctx context.Context, id int) (*models.User, error) {
	query := `
	SELECT id, username, full_name, email, password_hash, COALESCE(codeforces_handle, ''), onboarding_step, created_at
	FROM users
	WHERE id = $1
	`
	var userInfo models.User
	err := pgs.pool.QueryRow(ctx, query, id).Scan(
		&userInfo.ID,
		&userInfo.Username,
		&userInfo.FullName,
		&userInfo.Email,
		&userInfo.PasswordHash,
		&userInfo.CodeforcesHandle,
		&userInfo.OnboardingStep,
		&userInfo.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to get user by id: %w", err)
	}
	return &userInfo, nil
}
func (pgs *PostgresUserStore) GetUserByUsername(ctx context.Context, username string) (*models.User, error) {
	query := `
	SELECT id, username, full_name, email, password_hash, COALESCE(codeforces_handle, ''), onboarding_step, created_at
	FROM users
	WHERE LOWER(username) = LOWER($1)
	`
	var userInfo models.User
	err := pgs.pool.QueryRow(ctx, query, strings.TrimSpace(username)).Scan(
		&userInfo.ID,
		&userInfo.Username,
		&userInfo.FullName,
		&userInfo.Email,
		&userInfo.PasswordHash,
		&userInfo.CodeforcesHandle,
		&userInfo.OnboardingStep,
		&userInfo.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to get user by username: %w", err)
	}
	return &userInfo, nil
}
func (pgs *PostgresUserStore) GetUserByCodeforces(ctx context.Context, codeforces string) (*models.User, error) {
	query := `
	SELECT id, username, full_name, email, password_hash, COALESCE(codeforces_handle, ''), onboarding_step, created_at
	FROM users
	WHERE LOWER(codeforces_handle) = LOWER($1)
	`
	var userInfo models.User
	err := pgs.pool.QueryRow(ctx, query, strings.TrimSpace(codeforces)).Scan(
		&userInfo.ID,
		&userInfo.Username,
		&userInfo.FullName,
		&userInfo.Email,
		&userInfo.PasswordHash,
		&userInfo.CodeforcesHandle,
		&userInfo.OnboardingStep,
		&userInfo.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to get user by codeforces: %w", err)
	}
	return &userInfo, nil
}
func (pgs *PostgresUserStore) UpdateCodeforcesHandle(ctx context.Context, userID int, handle string) error {
	query := `
		UPDATE users
		SET codeforces_handle = $1
		WHERE id = $2;
	`
	_, err := pgs.pool.Exec(ctx, query, handle, userID)
	if err != nil {
		return fmt.Errorf("failed to update codeforces handle: %w", err)
	}
	return nil
}

func (pgs *PostgresUserStore) UpdateOnboardingStep(ctx context.Context, userID int, step string) error {
	query := `
		UPDATE users
		SET onboarding_step = $1
		WHERE id = $2;
	`
	_, err := pgs.pool.Exec(ctx, query, step, userID)
	if err != nil {
		return fmt.Errorf("failed to update onboarding step: %w", err)
	}
	return nil
}

func (pgs *PostgresUserStore) CreateMatch(ctx context.Context, match *models.Match, challengerID, opponentID int) (int, error) {
	tx, err := pgs.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	if match.Status == "" {
		match.Status = "in_progress"
	}
	if match.NumberOfProblems == 0 {
		match.NumberOfProblems = 5
	}
	if match.StartedAt.IsZero() {
		match.StartedAt = time.Now()
	}

	matchQuery := `
		INSERT INTO matches (num_problems, starting_rating, duration_minutes, status, went_to_tiebreaker, started_at, ended_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id;
	`
	var matchID int
	err = tx.QueryRow(ctx, matchQuery,
		match.NumberOfProblems,
		match.StartingRating,
		match.DurationMinutes,
		match.Status,
		match.WentToTiebreaker,
		match.StartedAt,
		match.EndedAt,
	).Scan(&matchID)
	if err != nil {
		return 0, fmt.Errorf("failed to insert match: %w", err)
	}

	playerQuery := `
		INSERT INTO match_players (match_id, user_id, role, score, is_winner)
		VALUES ($1, $2, $3, $4, $5);
	`

	// Insert challenger
	_, err = tx.Exec(ctx, playerQuery, matchID, challengerID, "challenger", 0, false)
	if err != nil {
		return 0, fmt.Errorf("failed to insert challenger: %w", err)
	}

	// Insert opponent (accepter)
	_, err = tx.Exec(ctx, playerQuery, matchID, opponentID, "accepter", 0, false)
	if err != nil {
		return 0, fmt.Errorf("failed to insert opponent: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("failed to commit transaction: %w", err)
	}

	match.ID = matchID
	return matchID, nil
}

func (pgs *PostgresUserStore) GetMatchByID(ctx context.Context, matchID int) (*models.Match, error) {
	query := `
		SELECT id, num_problems, starting_rating, duration_minutes, status, went_to_tiebreaker, started_at, ended_at
		FROM matches
		WHERE id = $1;
	`
	var m models.Match
	err := pgs.pool.QueryRow(ctx, query, matchID).Scan(
		&m.ID,
		&m.NumberOfProblems,
		&m.StartingRating,
		&m.DurationMinutes,
		&m.Status,
		&m.WentToTiebreaker,
		&m.StartedAt,
		&m.EndedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to get match by id: %w", err)
	}
	return &m, nil
}

func (pgs *PostgresUserStore) GetMatchPlayers(ctx context.Context, matchID int) ([]models.MatchPlayer, error) {
	query := `
		SELECT match_id, user_id, role, score, is_winner
		FROM match_players
		WHERE match_id = $1;
	`
	rows, err := pgs.pool.Query(ctx, query, matchID)
	if err != nil {
		return nil, fmt.Errorf("failed to get match players: %w", err)
	}
	defer rows.Close()

	var players []models.MatchPlayer
	for rows.Next() {
		var p models.MatchPlayer
		if err := rows.Scan(&p.MatchID, &p.UserID, &p.Role, &p.Score, &p.IsWinner); err != nil {
			return nil, err
		}
		players = append(players, p)
	}
	return players, nil
}

func (pgs *PostgresUserStore) UpdateMatchFinished(ctx context.Context, matchID int, winnerUsername *string, scores map[string]int) error {
	tx, err := pgs.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	status := "completed"
	if winnerUsername == nil {
		status = "draw"
	}

	matchQuery := `
		UPDATE matches
		SET status = $1, ended_at = NOW()
		WHERE id = $2;
	`
	_, err = tx.Exec(ctx, matchQuery, status, matchID)
	if err != nil {
		return fmt.Errorf("failed to update match status: %w", err)
	}

	for username, score := range scores {
		isWinner := false
		if winnerUsername != nil && *winnerUsername == username {
			isWinner = true
		}

		playerQuery := `
			UPDATE match_players
			SET score = $1, is_winner = $2
			WHERE match_id = $3 AND user_id = (SELECT id FROM users WHERE username = $4);
		`
		_, err = tx.Exec(ctx, playerQuery, score, isWinner, matchID, username)
		if err != nil {
			return fmt.Errorf("failed to update player score for %s: %w", username, err)
		}
	}

	return tx.Commit(ctx)
}

func (pgs *PostgresUserStore) GetMatchHistory(ctx context.Context, userID int) ([]models.MatchHistoryItem, error) {
	query := `
		SELECT 
			m.id,
			m.num_problems,
			m.starting_rating,
			m.duration_minutes,
			m.status,
			COALESCE(m.ended_at, m.started_at) as match_date,
			mp.score as my_score,
			mp.is_winner as my_is_winner,
			COALESCE(opp_u.username, 'Opponent') as opp_username,
			COALESCE(opp_mp.score, 0) as opp_score,
			COALESCE(opp_mp.is_winner, false) as opp_is_winner
		FROM match_players mp
		JOIN matches m ON m.id = mp.match_id
		LEFT JOIN match_players opp_mp ON opp_mp.match_id = m.id AND opp_mp.user_id != mp.user_id
		LEFT JOIN users opp_u ON opp_u.id = opp_mp.user_id
		WHERE mp.user_id = $1 AND m.status IN ('completed', 'draw')
		ORDER BY m.started_at DESC
		LIMIT 50;
	`
	rows, err := pgs.pool.Query(ctx, query, userID)
	if err != nil {
		return nil, fmt.Errorf("failed to query match history: %w", err)
	}
	defer rows.Close()

	var history []models.MatchHistoryItem
	for rows.Next() {
		var (
			matchID         int
			numProblems     int
			startingRating  int
			durationMinutes int
			status          string
			matchDate       time.Time
			myScore         int
			myIsWinner      bool
			oppUsername     string
			oppScore        int
			oppIsWinner     bool
		)

		err := rows.Scan(
			&matchID,
			&numProblems,
			&startingRating,
			&durationMinutes,
			&status,
			&matchDate,
			&myScore,
			&myIsWinner,
			&oppUsername,
			&oppScore,
			&oppIsWinner,
		)
		if err != nil {
			return nil, fmt.Errorf("failed to scan match history row: %w", err)
		}

		result := "Draw"
		ratingChange := "+0"
		if myIsWinner {
			result = "Won"
			ratingChange = "+25"
		} else if oppIsWinner {
			result = "Lost"
			ratingChange = "-25"
		}

		format := fmt.Sprintf("%d Problems · %d+ · %dm", numProblems, startingRating, durationMinutes)

		history = append(history, models.MatchHistoryItem{
			ID:           strconv.Itoa(matchID),
			Opponent:     oppUsername,
			Format:       format,
			Result:       result,
			RatingChange: ratingChange,
			Date:         matchDate.Format("Jan 02, 2006"),
		})
	}

	if history == nil {
		history = []models.MatchHistoryItem{}
	}
	return history, nil
}

func (pgs *PostgresUserStore) UpdateUserProfile(ctx context.Context, userID int, fullName, email string) error {
	query := `
		UPDATE users
		SET full_name = $1, email = $2
		WHERE id = $3;
	`
	_, err := pgs.pool.Exec(ctx, query, strings.TrimSpace(fullName), strings.ToLower(strings.TrimSpace(email)), userID)
	if err != nil {
		return fmt.Errorf("failed to update user profile: %w", err)
	}
	return nil
}
