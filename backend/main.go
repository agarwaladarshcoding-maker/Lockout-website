package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"lockout-backend/internal/database"
	"lockout-backend/internal/handlers"
	"lockout-backend/internal/ws"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

func enableCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
		} else {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie")
		w.Header().Set("Access-Control-Expose-Headers", "Set-Cookie")

		// Handle preflight browser requests
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func main() {
	// Auto-load .env file if present
	if data, err := os.ReadFile(".env"); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			if len(parts) == 2 && os.Getenv(parts[0]) == "" {
				os.Setenv(parts[0], parts[1])
			}
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// 1. Connect to PostgreSQL
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://postgres:labpass123@127.0.0.1:5432/lockout?sslmode=disable"
	}

	dbPool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Printf("⚠️ Warning: Unable to connect to PostgreSQL (%v). Server will start, but DB routes will fail until Postgres is awake.\n", err)
	} else if err := dbPool.Ping(ctx); err != nil {
		log.Printf("⚠️ Warning: PostgreSQL ping failed (%v).\n", err)
	} else {
		fmt.Println(" Connected to PostgreSQL successfully")
		defer dbPool.Close()
	}

	// 2. Connect to Redis
	redisAddr := os.Getenv("REDIS_ADDR")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}

	rdb := redis.NewClient(&redis.Options{
		Addr: redisAddr,
	})
	defer rdb.Close()

	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("⚠️ Warning: Redis ping failed (%v). Start Redis on %s.\n", err, redisAddr)
	} else {
		fmt.Println(" Connected to Redis successfully")
	}

	// 3. Initialize Stores, Hub & Handlers
	userStore := database.NewPostgresUserStore(dbPool)
	sessionStore := database.NewRedisSessionStore(rdb)
	hub := ws.NewHub()

	authHandler := handlers.NewAuthHandler(userStore, sessionStore)
	wsHandler := handlers.NewWSHandler(hub, userStore, sessionStore)

	// 4. Standard Go ServeMux Routing Table
	mux := http.NewServeMux()

	// Authentication Endpoints
	mux.HandleFunc("POST /api/auth/signup", authHandler.HandleSignUp)
	mux.HandleFunc("POST /api/auth/signin", authHandler.HandleSignIn)
	mux.HandleFunc("GET /api/auth/me", authHandler.HandleAutoLogin)
	mux.HandleFunc("POST /api/auth/logout", authHandler.HandleLogout)

	// Codeforces Verification Endpoints
	mux.HandleFunc("POST /api/onboarding/codeforces/start", authHandler.HandleStartCFVerification)
	mux.HandleFunc("POST /api/onboarding/codeforces/verify", authHandler.HandleVerifyCF)

	// 1v1 Challenge & Matchmaking Endpoints
	mux.HandleFunc("POST /api/challenges", authHandler.ChallengeNew)
	mux.HandleFunc("GET /api/challenges/pending", authHandler.HandleGetPendingChallenge)
	mux.HandleFunc("POST /api/challenges/decline", authHandler.HandleDeclineChallenge)
	mux.HandleFunc("POST /api/challenges/accept", authHandler.HandleAcceptChallenge)
	mux.HandleFunc("GET /api/challenges/status", authHandler.HandleGetChallengeStatus)

	// Codeforces Problem Picker
	mux.HandleFunc("POST /api/problems/pick", authHandler.HandleProblemPicker)

	// Real-Time WebSocket Game Engine (/ws/matches/{id})
	mux.HandleFunc("/ws/matches/", wsHandler.HandleWebSocket)

	// Health Check
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok","message":"Lockout backend is live"}`))
	})

	// 5. Wrap with CORS Middleware & Start Server
	handler := enableCORS(mux)

	port := ":8080"
	fmt.Printf("🚀 Lockout server running on http://localhost%s\n", port)
	if err := http.ListenAndServe(port, handler); err != nil {
		log.Fatalf("Server shutdown error: %v\n", err)
	}
}
