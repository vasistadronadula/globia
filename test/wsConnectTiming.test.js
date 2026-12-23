import { describe, expect, it } from 'vitest';
import { connectTimingForAttempt } from '../shared/net/wsConnectTiming.js';

describe('connectTimingForAttempt', () => {
  it('gives remote TLS sockets a generous cold-start handshake window and fast initial retries', () => {
    expect(connectTimingForAttempt('wss://globia-ws.onrender.com/wg', 1, false)).toEqual({
      timeoutMs: 25000,
      retryDelayMs: 1200,
    });
    expect(connectTimingForAttempt('wss://globia-ws.onrender.com/wg', 2, false)).toEqual({
      timeoutMs: 20000,
      retryDelayMs: 1200,
    });
    expect(connectTimingForAttempt('wss://globia-ws.onrender.com/wg', 3, false)).toEqual({
      timeoutMs: 12000,
      retryDelayMs: 1200,
    });
    expect(connectTimingForAttempt('wss://globia-ws.onrender.com/wg', 6, false)).toEqual({
      timeoutMs: 12000,
      retryDelayMs: 2500,
    });
  });

  it('uses short failover windows during mid-game rejoin hold and on local ws:// sockets', () => {
    expect(connectTimingForAttempt('wss://globia-ws.onrender.com/wg', 1, true)).toEqual({
      timeoutMs: 6000,
      retryDelayMs: 1000,
    });
    expect(connectTimingForAttempt('ws://localhost:3002/wg', 1, false)).toEqual({
      timeoutMs: 6000,
      retryDelayMs: 1000,
    });
  });
});
