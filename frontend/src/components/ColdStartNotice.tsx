import { useEffect, useState } from "react";
import { subscribeSlowRequests } from "../api";

/**
 * The API runs on a free Render instance that sleeps after 15 minutes of no
 * traffic and takes about a minute to wake. When a request passes four seconds
 * this says so plainly, instead of leaving a spinner that looks like a hang.
 */
export function ColdStartNotice() {
  const [slow, setSlow] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => subscribeSlowRequests(setSlow), []);

  useEffect(() => {
    if (!slow) {
      setSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [slow]);

  if (!slow) return null;

  return (
    <div className="cold-start" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>
        <strong>Waking the API.</strong> It runs on a free instance that sleeps when idle, so the first request after a
        quiet spell can take up to a minute. Nothing is being estimated while we wait
        {seconds > 0 ? ` (${seconds}s)` : ""}.
      </span>
    </div>
  );
}
