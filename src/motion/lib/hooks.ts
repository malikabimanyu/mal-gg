"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Live media query. `serverValue` is what the server render (and hydration) sees, so the first
 * client render matches the HTML; the real value follows right after hydration.
 */
export function useMediaQuery(query: string, serverValue: boolean): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/**
 * Reduced-motion preference. The server assumes "reduce", so the HTML is the still gallery
 * (which is also what visitors without JavaScript keep); the moving one takes over after
 * hydration for everyone else.
 */
export const useReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)", true);
