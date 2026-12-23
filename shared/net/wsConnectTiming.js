/**
 * Choose WebSocket handshake timeout and retry delay per attempt.
 * Remote cold-starts (e.g. Render free-tier wake-ups) need a longer initial
 * handshake window so Attempt 1 does not abort mid-boot, while mid-game drops
 * keep short failover intervals within HOLD_MS.
 */
export function connectTimingForAttempt(wsUrl, attempt = 1, inHold = false) {
  const isRemoteSecure = /^wss:\/\//i.test(String(wsUrl || ""));
  if (inHold || !isRemoteSecure) {
    return { timeoutMs: 6000, retryDelayMs: 1000 };
  }
  const timeoutMs = attempt <= 1 ? 25000 : attempt === 2 ? 20000 : 12000;
  const retryDelayMs = attempt <= 5 ? 1200 : 2500;
  return { timeoutMs, retryDelayMs };
}
