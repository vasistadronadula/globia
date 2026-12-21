function isLocalHostOrLan(value) {
  if (!value) return false;
  const clean = String(value)
    .replace(/^https?:\/\/|^wss?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .toLowerCase();
  return (
    clean === "localhost" ||
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "[::1]" ||
    /^(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(clean)
  );
}

export default function config() {
  const hasWindow = typeof window !== "undefined";
  const isHttps = hasWindow ? window.location.protocol === "https:" : true;
  const prefixHttp = (isHttps ? "https" : "http") + "://";
  const prefixWs = (isHttps ? "wss" : "ws") + "://";

  const hostname = hasWindow ? window.location.hostname : "localhost";
  const pageHost = hasWindow ? window.location.host : "localhost";
  const onRemoteOrigin = hasWindow && !isLocalHostOrLan(hostname);

  // A phone on the LAN must contact the development machine for all three services.
  const devHost =
    process.env.NODE_ENV === "development" && isLocalHostOrLan(hostname) && hostname !== "localhost" && hostname !== "127.0.0.1"
      ? hostname
      : "localhost";

  const envApi = process.env.NEXT_PUBLIC_API_URL;
  const envAuth = process.env.NEXT_PUBLIC_AUTH_URL ?? envApi;
  const envWs = process.env.NEXT_PUBLIC_WS_HOST;

  const resolvedApi =
    onRemoteOrigin && (!envApi || isLocalHostOrLan(envApi))
      ? pageHost
      : envApi ?? `${devHost}:3001`;

  const resolvedAuth =
    onRemoteOrigin && (!envAuth || isLocalHostOrLan(envAuth))
      ? pageHost
      : envAuth ?? `${devHost}:3004`;

  // Never point a remote HTTPS/HTTP visitor to wss://localhost:3002 when no hosted
  // WebSocket host is configured; return null so MultiplayerProvider enters offline mode cleanly.
  let websocketUrl = null;
  if (!onRemoteOrigin) {
    websocketUrl = prefixWs + (envWs ?? envApi ?? `${devHost}:3002`) + "/wg";
  } else if (envWs && !isLocalHostOrLan(envWs)) {
    websocketUrl = prefixWs + envWs + "/wg";
  } else if (envApi && !isLocalHostOrLan(envApi)) {
    websocketUrl = prefixWs + envApi + "/wg";
  }

  return {
    apiUrl: prefixHttp + resolvedApi,
    authUrl: prefixHttp + resolvedAuth,
    websocketUrl,
  };
}
