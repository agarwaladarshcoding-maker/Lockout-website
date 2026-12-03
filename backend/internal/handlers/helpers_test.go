package handlers

import "testing"

func TestIsOriginAllowed(t *testing.T) {
	t.Setenv("ALLOWED_ORIGINS", "")
	if !IsOriginAllowed("http://localhost:3000") {
		t.Fatal("expected localhost:3000 allowed in dev mode")
	}
	if IsOriginAllowed("https://evil.example.com") {
		t.Fatal("expected external origin blocked in dev mode when ALLOWED_ORIGINS unset")
	}

	t.Setenv("ALLOWED_ORIGINS", "https://lockout.vercel.app,https://*.vercel.app")
	if !IsOriginAllowed("https://lockout.vercel.app") {
		t.Fatal("expected exact origin allowed")
	}
	if !IsOriginAllowed("https://preview-123.vercel.app") {
		t.Fatal("expected wildcard vercel preview origin allowed")
	}
	if IsOriginAllowed("https://evil.com") {
		t.Fatal("expected non-matching origin blocked")
	}
}

func TestSplitCFProblemID(t *testing.T) {
	cid, idx := splitCFProblemID("1807G1")
	if cid != "1807" || idx != "G1" {
		t.Fatalf("got (%q, %q), want (1807, G1)", cid, idx)
	}
}
