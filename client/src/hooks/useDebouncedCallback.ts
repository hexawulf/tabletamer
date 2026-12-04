import { useCallback, useEffect, useRef } from "react";

/**
 * Returns a debounced version of `fn`: calls are collapsed, and `fn` runs
 * `delay` ms after the last call. Used for the search box so typing in a
 * 100k-row table does not re-filter on every keystroke. The latest `fn` is
 * always used (no stale closures), and the timer is cleaned up on unmount.
 */
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number,
): (...args: A) => void {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const debounced = useCallback(
    (...args: A) => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        fnRef.current(...args);
      }, delay);
    },
    [delay],
  );

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  return debounced;
}
