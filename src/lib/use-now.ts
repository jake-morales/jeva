import { useEffect, useState } from 'react'

/** Current time that re-renders every `intervalMs`, so "x days waiting" stays honest on a page left open. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
