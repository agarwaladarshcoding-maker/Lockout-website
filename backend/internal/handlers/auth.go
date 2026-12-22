package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"lockout-backend/internal/database"
	"lockout-backend/internal/models"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

var (
	emailRegex    = regexp.MustCompile(`^[a-zA-Z0-9.!#$%&'*+/=?^_` + "`" + `{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$`)
	usernameRegex = regexp.MustCompile(`^[a-zA-Z0-9_]{3,20}$`)
)

func isEmailValid(e string) bool {
	return emailRegex.MatchString(e)
}

type AuthHandler struct {
	userStore    database.UserStore
	sessionStore database.SessionStore
}

func NewAuthHandler(userStore database.UserStore, sessionStore database.SessionStore) *AuthHandler {
	return &AuthHandler{
		userStore:    userStore,
		sessionStore: sessionStore,
	}
}

// Request & Response Structs

type SignUpRequest struct {
	Username string `json:"username"`
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type SignInRequest struct {
	Email      string `json:"email"`
	Password   string `json:"password"`
	RememberMe *bool  `json:"remember_me,omitempty"`
}

type UserResponse struct {
	ID               int    `json:"id"`
	Username         string `json:"username"`
	FullName         string `json:"full_name"`
	Email            string `json:"email"`
	CodeforcesHandle string `json:"codeforces_handle"`
	OnboardingStep   string `json:"onboarding_step"`
}

type SignUpResponse struct {
	User  UserResponse `json:"user"`
	Token string       `json:"token,omitempty"`
}

type SignInResponse struct {
	User  UserResponse `json:"user"`
	Token string       `json:"token,omitempty"`
}

type AutoLoginResponse struct {
	User          UserResponse `json:"user"`
	ActiveMatchID *int         `json:"active_match_id,omitempty"`
}

type LogoutResponse struct {
	Message string `json:"message"`
}

func toUserResponse(u *models.User) UserResponse {
	return UserResponse{
		ID:               u.ID,
		Username:         u.Username,
		FullName:         u.FullName,
		Email:            u.Email,
		CodeforcesHandle: u.CodeforcesHandle,
		OnboardingStep:   u.OnboardingStep,
	}
}

// Security & Crypto Helpers

func HashPassword(password string) (string, error) {
	bytes, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	return string(bytes), err
}

func CheckPasswordHash(password, hash string) bool {
	err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password))
	return err == nil
}

func generateToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// Helper to set session cookie supporting both local HTTP and remote HTTPS cross-origin
func setSessionCookie(w http.ResponseWriter, r *http.Request, token string, maxAge int) {
	origin := r.Header.Get("Origin")
	isHTTPS := r.TLS != nil ||
		strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") ||
		strings.HasPrefix(origin, "https://")

	sameSite := http.SameSiteLaxMode
	secure := false
	if isHTTPS {
		sameSite = http.SameSiteNoneMode
		secure = true
	}

	cookie := &http.Cookie{
		Name:     "session_id",
		Value:    token,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   secure,
		SameSite: sameSite,
	}
	http.SetCookie(w, cookie)
}

func (h *AuthHandler) HandleSignUp(w http.ResponseWriter, r *http.Request) {
	var req SignUpRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid JSON format", http.StatusBadRequest)
		return
	}

	req.Username = strings.TrimSpace(req.Username)
	req.FullName = strings.TrimSpace(req.FullName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	if !usernameRegex.MatchString(req.Username) ||
		!isEmailValid(req.Email) ||
		len(req.FullName) < 3 || len(req.FullName) > 50 ||
		len(req.Password) < 8 || len(req.Password) > 50 {
		writeJSONError(w, "Invalid input: check username (3-20 alphanumeric/underscore), full name (3-50 chars), email, and password (8-50 chars).", http.StatusBadRequest)
		return
	}

	if existing, _ := h.userStore.GetUserByEmail(r.Context(), req.Email); existing != nil {
		writeJSONError(w, "Email is already registered", http.StatusConflict)
		return
	}

	if existing, _ := h.userStore.GetUserByUsername(r.Context(), req.Username); existing != nil {
		writeJSONError(w, "Username is already taken", http.StatusConflict)
		return
	}

	passwordHash, err := HashPassword(req.Password)
	if err != nil {
		writeJSONError(w, "Failed to hash password", http.StatusInternalServerError)
		return
	}

	user := models.User{
		Username:       req.Username,
		FullName:       req.FullName,
		Email:          req.Email,
		PasswordHash:   passwordHash,
		OnboardingStep: "LINK_CODEFORCES",
	}

	userID, err := h.userStore.CreateUser(r.Context(), &user)
	if err != nil {
		writeJSONError(w, "Error creating user account", http.StatusInternalServerError)
		return
	}
	user.ID = userID

	token, err := generateToken()
	if err != nil {
		writeJSONError(w, "Error generating session token", http.StatusInternalServerError)
		return
	}

	sessionTTL := 30 * 24 * time.Hour
	if err := h.sessionStore.CreateSession(r.Context(), token, userID, sessionTTL); err != nil {
		writeJSONError(w, "Error saving session", http.StatusInternalServerError)
		return
	}

	setSessionCookie(w, r, token, int(sessionTTL.Seconds()))

	writeJSON(w, http.StatusCreated, SignUpResponse{
		User:  toUserResponse(&user),
		Token: token,
	})
}

func (h *AuthHandler) HandleSignIn(w http.ResponseWriter, r *http.Request) {
	var req SignInRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid JSON format", http.StatusBadRequest)
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	user, err := h.userStore.GetUserByEmail(r.Context(), email)
	if err != nil {
		writeJSONError(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	if !CheckPasswordHash(req.Password, user.PasswordHash) {
		writeJSONError(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	token, err := generateToken()
	if err != nil {
		writeJSONError(w, "Error generating session token", http.StatusInternalServerError)
		return
	}

	rememberMe := true
	if req.RememberMe != nil {
		rememberMe = *req.RememberMe
	}

	sessionTTL := 30 * 24 * time.Hour
	cookieMaxAge := int(sessionTTL.Seconds())
	if !rememberMe {
		sessionTTL = 24 * time.Hour
		cookieMaxAge = 0 // browser session cookie
	}

	if err := h.sessionStore.CreateSession(r.Context(), token, user.ID, sessionTTL); err != nil {
		writeJSONError(w, "Error saving session", http.StatusInternalServerError)
		return
	}

	setSessionCookie(w, r, token, cookieMaxAge)

	writeJSON(w, http.StatusOK, SignInResponse{
		User:  toUserResponse(user),
		Token: token,
	})
}

func (h *AuthHandler) HandleAutoLogin(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Not logged in", http.StatusUnauthorized)
		return
	}

	user, err := h.userStore.GetUserByID(r.Context(), userID)
	if err != nil || user == nil {
		writeJSONError(w, "User not found", http.StatusUnauthorized)
		return
	}

	var activeMatchID *int
	if status, err := h.sessionStore.GetPlayerStatus(r.Context(), userID); err == nil && strings.HasPrefix(status, "IN_MATCH:") {
		mIDStr := strings.TrimPrefix(status, "IN_MATCH:")
		if mID, err := strconv.Atoi(mIDStr); err == nil {
			if m, err := h.userStore.GetMatchByID(r.Context(), mID); err == nil && m != nil && m.Status == "in_progress" {
				activeMatchID = &mID
			} else {
				_ = h.sessionStore.ClearPlayerInMatch(r.Context(), userID)
			}
		}
	}

	writeJSON(w, http.StatusOK, AutoLoginResponse{
		User:          toUserResponse(user),
		ActiveMatchID: activeMatchID,
	})
}

func (h *AuthHandler) HandleLogout(w http.ResponseWriter, r *http.Request) {
	token := extractSessionToken(r, false)
	if token == "" {
		writeJSONError(w, "Not logged in", http.StatusUnauthorized)
		return
	}

	if err := h.sessionStore.DeleteSession(r.Context(), token); err != nil {
		log.Printf("Warning: failed to delete session in Redis: %v\n", err)
	}

	setSessionCookie(w, r, "", -1)

	writeJSON(w, http.StatusOK, LogoutResponse{
		Message: "Logged out successfully",
	})
}

type UpdateProfileRequest struct {
	FullName string `json:"full_name"`
	Email    string `json:"email"`
}

// PUT /api/auth/profile - Updates user full name and email
func (h *AuthHandler) HandleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	userID, _, err := authenticateRequest(r, h.sessionStore)
	if err != nil {
		writeJSONError(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}

	var req UpdateProfileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, "Invalid JSON body", http.StatusBadRequest)
		return
	}

	fullName := strings.TrimSpace(req.FullName)
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if len(fullName) < 3 || len(fullName) > 50 || email == "" {
		writeJSONError(w, "Full name must be 3-50 characters and email cannot be empty", http.StatusBadRequest)
		return
	}

	if !isEmailValid(email) {
		writeJSONError(w, "Invalid email address format", http.StatusBadRequest)
		return
	}

	existingUser, _ := h.userStore.GetUserByEmail(r.Context(), email)
	if existingUser != nil && existingUser.ID != userID {
		writeJSONError(w, "Email is already taken by another account", http.StatusConflict)
		return
	}

	if err := h.userStore.UpdateUserProfile(r.Context(), userID, fullName, email); err != nil {
		writeJSONError(w, fmt.Sprintf("Failed to update profile: %v", err), http.StatusInternalServerError)
		return
	}

	updatedUser, err := h.userStore.GetUserByID(r.Context(), userID)
	if err != nil || updatedUser == nil {
		writeJSONError(w, "Failed to load updated user", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"message": "Profile updated successfully",
		"user":    toUserResponse(updatedUser),
	})
}
