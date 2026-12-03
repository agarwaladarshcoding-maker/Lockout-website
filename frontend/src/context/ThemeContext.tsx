"use client";

import React, { createContext, useContext, useEffect } from "react";
import { Theme as AstryxTheme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug } from "../astryx-themes";

type Theme = "light";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Strictly enforce light mode
    document.documentElement.classList.remove("dark");
    try {
      localStorage.removeItem("lockout-theme");
    } catch {
      // Ignore if localStorage is not accessible
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme: "light",
        toggleTheme: () => {},
        setTheme: () => {},
      }}
    >
      <AstryxTheme theme={themes[defaultThemeSlug]} mode="light">
        {children}
      </AstryxTheme>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
