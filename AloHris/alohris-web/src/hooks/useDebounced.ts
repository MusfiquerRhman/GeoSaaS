import { useEffect, useState } from "react";
export function useDebounced(value: string) {
  const [term, set] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => set(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return term;
}
