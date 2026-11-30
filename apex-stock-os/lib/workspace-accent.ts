import type { CSSProperties } from "react";

/** Presentation preference only; it never changes the meaning of error/success states. */
export type WorkspaceAccent = "red" | "emerald" | "blue";
export const WORKSPACE_ACCENT_KEY = "global-stock-workspace-accent-v1";

export const WORKSPACE_ACCENTS = {
  emerald: {
    main: "#14532D",
    mainDark: "#166534",
    bright: "#15803D",
    brightDark: "#22C55E",
    cost: "#64748B",
    costDark: "#94A3B8",
    profit: "#0284C7",
    profitDark: "#38BDF8",
    glow: "rgba(20, 83, 45, .20)",
    soft: "#DCFCE7",
    softDark: "rgba(34, 197, 94, .18)"
  },
  blue: {
    main: "#1E3A8A",
    mainDark: "#1D4ED8",
    bright: "#2563EB",
    brightDark: "#3B82F6",
    cost: "#64748B",
    costDark: "#94A3B8",
    profit: "#0D9488",
    profitDark: "#2DD4BF",
    glow: "rgba(30, 58, 138, .20)",
    soft: "#DBEAFE",
    softDark: "rgba(59, 130, 246, .18)"
  },
  red: {
    main: "#7F1D1D",
    mainDark: "#991B1B",
    bright: "#B91C1C",
    brightDark: "#F87171",
    cost: "#57534E",
    costDark: "#A8A29E",
    profit: "#0369A1",
    profitDark: "#38BDF8",
    glow: "rgba(127, 29, 29, .20)",
    soft: "#FEE2E2",
    softDark: "rgba(248, 113, 113, .18)"
  }
} as const;

export function isWorkspaceAccent(value: unknown): value is WorkspaceAccent {
  return value === "red" || value === "emerald" || value === "blue";
}

export function workspaceAccentVars(accent: WorkspaceAccent): CSSProperties {
  const c = WORKSPACE_ACCENTS[accent];
  return {
    "--gs-accent-light": c.main,
    "--gs-accent-dark": c.mainDark,
    "--gs-revenue-light": c.bright,
    "--gs-revenue-dark": c.brightDark,
    "--gs-cost-light": c.cost,
    "--gs-cost-dark": c.costDark,
    "--gs-profit-light": c.profit,
    "--gs-profit-dark": c.profitDark,
    "--gs-soft-light": c.soft,
    "--gs-soft-dark": c.softDark,
    "--apex-accent": c.main,
    "--apex-accent-bright": c.bright,
    "--apex-accent-soft": c.soft,
    "--apex-accent-glow": c.glow
  } as CSSProperties;
}
