function parseWebUrl(value: string) {
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url;
  } catch {
    return null;
  }
  return null;
}

function isLoopback(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function allowedAdminOrigin(request: Request) {
  const url = parseWebUrl(request.url);
  if (!url) return null;

  // Next can use the listening address in request.url. Compare the request's
  // HTTP authority with the configured origin and ignore forwarded host headers.
  const authority = request.headers.get("host") ?? url.host;
  const incoming = parseWebUrl(`${url.protocol}//${authority}`);
  if (!incoming || incoming.pathname !== "/" || incoming.search || incoming.hash) return null;

  const configured = process.env.ADMIN_SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured) return isLoopback(incoming.hostname) ? incoming : null;

  const trusted = parseWebUrl(configured);
  if (!trusted || incoming.origin !== trusted.origin) return null;
  if (trusted.protocol === "http:" && !isLoopback(trusted.hostname)) return null;
  return trusted;
}
