"use client";

const BROWSER_TIMEZONE_KEY = "browser_timezone";

export function detectBrowserTimezone(): string {
  if (typeof window === "undefined") {
    return "UTC";
  }

  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return detected;
  } catch {
    return "UTC";
  }
}

export function getStoredBrowserTimezone(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return localStorage.getItem(BROWSER_TIMEZONE_KEY);
  } catch {
    return null;
  }
}

export function storeBrowserTimezone(): string {
  const timezone = detectBrowserTimezone();

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(BROWSER_TIMEZONE_KEY, timezone);
    } catch {
      // Ignore localStorage errors
    }
  }

  return timezone;
}

export function getBrowserTimezone(): string {
  const stored = getStoredBrowserTimezone();
  if (stored) {
    return stored;
  }

  return storeBrowserTimezone();
}

// Auto-detect and store timezone when this module is imported
if (typeof window !== "undefined") {
  storeBrowserTimezone();
}
