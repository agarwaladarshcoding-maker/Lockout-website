package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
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
			if !handlers.IsOriginAllowed(origin) {
				if r.Method == http.MethodOptions {
					w.WriteHeader(http.StatusForbidden)
					return
				}
			} else {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Credentials", "true")
			}
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie")
		w.Header().Set("Access-Control-Expose-Headers", "Set-Cookie")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func loadDotEnv(path string) {
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		val := strings.TrimSpace(parts[1])
		val = strings.Trim(val, `"'`)
		if key != "" && os.Getenv(key) == "" {
			_ = os.Setenv(key, val)
		}
	}
}

func buildRedisClient() (*redis.Client, error) {
	redisURL := strings.TrimSpace(os.Getenv("REDIS_URL"))
	if redisURL == "" {
		addr := strings.TrimSpace(os.Getenv("REDIS_ADDR"))
		if strings.HasPrefix(addr, "redis://") || strings.HasPrefix(addr, "rediss://") {
			redisURL = addr
		} else {
			if addr == "" {
				addr = "localhost:6379"
			}
			return redis.NewClient(&redis.Options{Addr: addr}), nil
		}
	}

	opts, err := redis.ParseURL(redisURL)
	if err != nil {
		return nil, fmt.Errorf("invalid REDIS_URL: %w", err)
	}
	return redis.NewClient(opts), nil
}

func resolveListenPort() string {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		return ":8080"
	}
	if !strings.HasPrefix(port, ":") {
		return ":" + port
	}
	return port
}

func main() {
	loadDotEnv(".env")

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	// 1. Connect to PostgreSQL
	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		log.Fatal("❌ DATABASE_URL environment variable is required")
	}

	dbPool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("❌ Unable to create PostgreSQL pool: %v", err)
	}
	defer dbPool.Close()

	if err := dbPool.Ping(ctx); err != nil {
		log.Printf("⚠️ Warning: PostgreSQL ping failed (%v). Retrying on requests.\n", err)
	} else {
		fmt.Println("✅ Connected to PostgreSQL successfully")
	}

	// 2. Connect to Redis
	rdb, err := buildRedisClient()
	if err != nil {
		log.Fatalf("❌ Redis configuration error: %v", err)
	}
	defer rdb.Close()

	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("⚠️ Warning: Redis ping failed (%v).\n", err)
	} else {
		fmt.Println("✅ Connected to Redis successfully")
	}

	// 3. Initialize Stores & Ensure Schema
	userStore := database.NewPostgresUserStore(dbPool)
	// The database may still be starting (a fresh Kubernetes or Compose stack).
	// Serving without tables would fail every request, so retry, then exit and
	// let the platform restart us.
	for attempt := 1; ; attempt++ {
		schemaCtx, schemaCancel := context.WithTimeout(context.Background(), 5*time.Second)
		err := userStore.EnsureSchema(schemaCtx)
		schemaCancel()
		if err == nil {
			fmt.Println("✅ Database schema verified")
			break
		}
		if attempt == 30 {
			log.Fatalf("❌ Failed to ensure database schema: %v", err)
		}
		log.Printf("⚠️ Database not ready (attempt %d): %v", attempt, err)
		time.Sleep(2 * time.Second)
	}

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
	mux.HandleFunc("PUT /api/auth/profile", authHandler.HandleUpdateProfile)

	// Codeforces Verification Endpoints
	mux.HandleFunc("POST /api/onboarding/codeforces/start", authHandler.HandleStartCFVerification)
	mux.HandleFunc("POST /api/onboarding/codeforces/verify", authHandler.HandleVerifyCF)
	mux.HandleFunc("POST /api/onboarding/codeforces/direct-link", authHandler.HandleDirectLinkCF)

	// 1v1 Challenge & Matchmaking Endpoints
	mux.HandleFunc("POST /api/challenges", authHandler.ChallengeNew)
	mux.HandleFunc("GET /api/challenges/pending", authHandler.HandleGetPendingChallenge)
	mux.HandleFunc("POST /api/challenges/decline", authHandler.HandleDeclineChallenge)
	mux.HandleFunc("POST /api/challenges/accept", authHandler.HandleAcceptChallenge)
	mux.HandleFunc("POST /api/challenges/cancel", authHandler.HandleCancelChallenge)
	mux.HandleFunc("GET /api/challenges/status", authHandler.HandleGetChallengeStatus)

	// Match History
	mux.HandleFunc("GET /api/matches/history", authHandler.HandleGetMatchHistory)

	// Codeforces Problem Picker
	mux.HandleFunc("POST /api/problems/pick", authHandler.HandleProblemPicker)

	// Real-Time WebSocket Game Engine (/ws/matches/{id})
	mux.HandleFunc("/ws/matches/", wsHandler.HandleWebSocket)

	// Health Check
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, pingCancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer pingCancel()

		dbStatus := "ok"
		if err := dbPool.Ping(pingCtx); err != nil {
			dbStatus = "error"
		}
		redisStatus := "ok"
		if err := rdb.Ping(pingCtx).Err(); err != nil {
			redisStatus = "error"
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"status":  "ok",
			"message": "Lockout backend is live",
			"db":      dbStatus,
			"redis":   redisStatus,
		})
	})

	// Readiness: unlike /api/health, fail while a dependency is unreachable,
	// so Kubernetes stops sending traffic to this pod.
	mux.HandleFunc("GET /api/ready", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, pingCancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer pingCancel()

		if dbPool.Ping(pingCtx) != nil || rdb.Ping(pingCtx).Err() != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})

	// 5. Wrap with CORS Middleware & Start Server
	handler := enableCORS(mux)

	port := resolveListenPort()
	fmt.Printf("🚀 Lockout server running on %s\n", port)
	server := &http.Server{Addr: port, Handler: handler, ReadHeaderTimeout: 10 * time.Second}

	// Finish in-flight requests when Kubernetes (or Render) sends SIGTERM.
	stop, stopCancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stopCancel()
	done := make(chan struct{})
	go func() {
		defer close(done)
		<-stop.Done()
		shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer shutdownCancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			log.Printf("Shutdown: %v", err)
		}
	}()

	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Server error: %v", err)
	}
	<-done
}
