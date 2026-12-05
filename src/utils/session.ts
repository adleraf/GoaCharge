/**
 * Lightweight browser session persistence for GoaCharge.
 * Avoids extra dependencies while preserving user/guest state across refreshes.
 */

export interface GoaChargeSession {
  mode: "guest" | "member";
  email?: string;
  signedInAt: string;
}

const SESSION_STORAGE_KEY = "goacharge_session";

/** Reads the persisted session from localStorage, returning null if absent or invalid. */
export function loadSession(): GoaChargeSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoaChargeSession>;
    if (parsed.mode !== "guest" && parsed.mode !== "member") return null;
    return {
      mode: parsed.mode,
      email: typeof parsed.email === "string" ? parsed.email : undefined,
      signedInAt:
        typeof parsed.signedInAt === "string" ? parsed.signedInAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Saves the active session to localStorage. */
export function saveSession(session: GoaChargeSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
}

/** Clears the saved session from localStorage. */
export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
