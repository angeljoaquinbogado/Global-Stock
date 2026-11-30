import type { CSSProperties } from "react";

/** Presentation preference only; it never changes the meaning of error/success states. */
export type WorkspaceAccent = "red" | "emerald" | "blue";
export const WORKSPACE_ACCENT_KEY = "global-stock-workspace-accent-v1";

export const WORKSPACE_ACCENTS = {
  emerald: {
    main: "#166534",
    bright: "#22C55E",
    glow: "rgba(22, 101, 52, .22)",
    soft: "#E4F3E8",
    bgLight: "#F6F4EC",
    textLight: "#14261B",
    mutedLight: "#465C4E",
    cardLight: "#FFFDF8",
    borderLight: "#DFDAC8"
  },
  red: {
    main: "#881337",
    bright: "#E11D48",
    glow: "rgba(136, 19, 55, .22)",
    soft: "#F9E6EC",
    bgLight: "#F6F4EC",
    textLight: "#261414",
    mutedLight: "#614747",
    cardLight: "#FFFDF8",
    borderLight: "#E4DCD0"
  },
  blue: {
    main: "#1E3A5F",
    bright: "#3B82F6",
    glow: "rgba(30, 58, 95, .22)",
    soft: "#E6EFFA",
    bgLight: "#F6F4EC",
    textLight: "#111827",
    mutedLight: "#475569",
    cardLight: "#FFFDF8",
    borderLight: "#DFDACB"
  }
} as const;

export function isWorkspaceAccent(value: unknown): value is WorkspaceAccent {
  return value === "red" || value === "emerald" || value === "blue";
}

export function workspaceAccentVars(accent: WorkspaceAccent): CSSProperties {
  const colors = WORKSPACE_ACCENTS[accent];
  return {
    "--apex-accent": colors.main,
    "--apex-accent-bright": colors.bright,
    "--apex-accent-soft": colors.soft,
    "--apex-accent-glow": colors.glow,
    "--gs-palette-bg": colors.bgLight,
    "--gs-palette-text": colors.textLight,
    "--gs-palette-muted": colors.mutedLight,
    "--gs-palette-card": colors.cardLight,
    "--gs-palette-border": colors.borderLight
  } as CSSProperties;
}
