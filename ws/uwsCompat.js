import http from 'node:http';
import { WebSocketServer } from 'ws';

function createReqWrapper(nodeReq, params = [], queryStr = '') {
  return {
    getHeader(name) {
      const val = nodeReq.headers[String(name).toLowerCase()];
      if (Array.isArray(val)) return val.join(', ');
      return val || '';
    },
    getParameter(index) {
      return params[index] !== undefined ? decodeURIComponent(params[index]) : '';
    },
    getQuery() {
      return queryStr || '';
    },
    getUrl() {
      const q = (nodeReq.url || '/').indexOf('?');
      return q === -1 ? (nodeReq.url || '/') : nodeReq.url.slice(0, q);
    },
    forEach(cb) {
      for (const [k, v] of Object.entries(nodeReq.headers)) {
        cb(k, Array.isArray(v) ? v.join(', ') : String(v ?? ''));
      }
    },
  };
}

function createResWrapper(nodeRes) {
  let statusCode = 200;
  let ended = false;
  const headers = {};
  const wrapper = {
    writeStatus(status) {
      const parsed = parseInt(String(status), 10);
      if (Number.isFinite(parsed)) statusCode = parsed;
      return wrapper;
    },
    writeHeader(key, value) {
      headers[key] = String(value);
      return wrapper;
    },
    onAborted(_cb) {
      return wrapper;
    },
    cork(fn) {
      fn();
      return wrapper;
    },
    end(body) {
      if (ended || nodeRes.writableEnded) return wrapper;
      ended = true;
      nodeRes.writeHead(statusCode, headers);
      nodeRes.end(body !== undefined ? body : '');
      return wrapper;
    },
  };
  return wrapper;
}

function compileRoute(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:([a-zA-Z0-9_]+)/g, '([^/]+)');
  return new RegExp(`^${escaped}$`);
}

function wrapWs(rawWs, userData) {
  const wrapped = Object.assign({
    send(data, isBinary = false) {
      if (rawWs.readyState !== 1) return 0;
      if (typeof data === 'string') {
        rawWs.send(data, { binary: false });
      } else if (data instanceof ArrayBuffer) {
        rawWs.send(Buffer.from(data), { binary: Boolean(isBinary) });
      } else {
        rawWs.send(data, { binary: Boolean(isBinary) });
      }
      return 1;
    },
    close() {
      try { rawWs.close(); } catch {}
    },
    end(code, message) {
      try { rawWs.close(code, message); } catch {}
    },
    getBufferedAmount() {
      return rawWs.bufferedAmount || 0;
    },
    getUserData() {
      return userData;
    },
    getRemoteAddressAsText() {
      return Buffer.from(userData?.ip || '');
    },
  }, userData || {});
  wrapped._raw = rawWs;
  return wrapped;
}

function App() {
  const getRoutes = [];
  const wsRoutes = new Map();
  let server = null;

  const app = {
    get(pattern, handler) {
      getRoutes.push({ regex: compileRoute(pattern), handler });
      return app;
    },
    ws(path, behavior) {
      const wss = new WebSocketServer({
        noServer: true,
        maxPayload: behavior.maxPayloadLength || 64 * 1024 * 1024,
        perMessageDeflate: Boolean(behavior.compression),
      });
      wsRoutes.set(path, { behavior, wss });
      return app;
    },
    listen(host, port, cb) {
      let listenHost = '0.0.0.0';
      let listenPort = host;
      let callback = port;
      if (typeof host === 'string') {
        listenHost = host;
        listenPort = port;
        callback = cb;
      }

      server = http.createServer((nodeReq, nodeRes) => {
        const rawUrl = nodeReq.url || '/';
        const qIdx = rawUrl.indexOf('?');
        const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
        const queryStr = qIdx === -1 ? '' : rawUrl.slice(qIdx + 1);

        if (nodeReq.method === 'GET' || nodeReq.method === 'OPTIONS') {
          for (const route of getRoutes) {
            const match = pathname.match(route.regex);
            if (match) {
              const req = createReqWrapper(nodeReq, match.slice(1), queryStr);
              const res = createResWrapper(nodeRes);
              route.handler(res, req);
              return;
            }
          }
        }
        nodeRes.writeHead(404, { 'Content-Type': 'text/plain' });
        nodeRes.end('Not found');
      });

      server.on('upgrade', (nodeReq, socket, head) => {
        const rawUrl = nodeReq.url || '/';
        const qIdx = rawUrl.indexOf('?');
        const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
        const queryStr = qIdx === -1 ? '' : rawUrl.slice(qIdx + 1);

        const entry = wsRoutes.get(pathname);
        if (!entry) {
          socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
          socket.destroy();
          return;
        }

        const { behavior, wss } = entry;
        const req = createReqWrapper(nodeReq, [], queryStr);
        let upgraded = false;
        let deniedStatus = '403 Forbidden';

        const handleOpen = (userData) => {
          upgraded = true;
          wss.handleUpgrade(nodeReq, socket, head, (rawWs) => {
            const socketAddr = nodeReq.socket?.remoteAddress || '';
            const merged = { ...(userData || {}) };
            if (!merged.ip || merged.ip === 'unknown') {
              merged.ip = socketAddr.replace(/^::ffff:/, '') || 'unknown';
            }
            const wrapped = wrapWs(rawWs, merged);
            if (behavior.open) behavior.open(wrapped, req);
            rawWs.on('message', (data, isBinary) => {
              if (!behavior.message) return;
              const ab = data instanceof ArrayBuffer
                ? data
                : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
              behavior.message(wrapped, ab, isBinary);
            });
            rawWs.on('close', (code, reason) => {
              if (behavior.close) behavior.close(wrapped, code, reason);
            });
            rawWs.on('error', () => {});
          });
        };

        if (behavior.upgrade) {
          const upgradeRes = {
            writeStatus(s) {
              deniedStatus = String(s);
              return upgradeRes;
            },
            writeHeader() {
              return upgradeRes;
            },
            end() {
              if (!upgraded) {
                socket.write(`HTTP/1.1 ${deniedStatus}\r\nConnection: close\r\n\r\n`);
                socket.destroy();
              }
            },
            upgrade(userData) {
              handleOpen(userData);
            },
          };
          behavior.upgrade(upgradeRes, req, {});
        } else {
          handleOpen({});
        }
      });

      server.listen(listenPort, listenHost, () => {
        if (typeof callback === 'function') callback(server);
      });
      server.on('error', (err) => {
        console.error('[wsCompat] Server error:', err.message);
        if (typeof callback === 'function') callback(null);
      });
      return app;
    },
  };

  return app;
}

export default {
  App,
  SHARED_COMPRESSOR: 1,
  DISABLED: 0,
};
