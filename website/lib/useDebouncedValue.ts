"use client";
import { useEffect, useState } from "react";

/** Returns `value` after it stops changing for `delayMs` (default 300ms).
 * Use for search inputs that fetch from the API, so typing does not
 * fire one request per keystroke. The input itself stays controlled
 * by the immediate value, so typing feels instant. */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
export default useDebouncedValue;
