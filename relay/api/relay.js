export const config = {
  runtime: 'edge',
  regions: ['hkg1'],
};

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
];

const FORWARD_REQ_HEADERS = ['range', 'accept', 'accept-language', 'user-agent', 'referer', 'origin'];
const STRIP_RES_HEADERS = new Set([
  'content-encoding',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'content-security-policy',
  'strict-transport-security',
]);

function isBlockedHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return BLOCKED_HOST_PATTERNS.some((re) => re.test(host));
}

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const secret = process.env.RELAY_SECRET?.trim();
  if (secret) {
    const provided = req.headers.get('x-relay-secret') || '';
    if (provided !== secret) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  const reqUrl = new URL(req.url);
  const targetRaw = reqUrl.searchParams.get('url');
  if (!targetRaw) {
    return new Response(JSON.stringify({ ok: true, region: 'hkg1', usage: '?url=<encoded>' }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  let target;
  try {
    target = new URL(targetRaw);
  } catch {
    return new Response('Invalid url parameter', { status: 400 });
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return new Response('Unsupported protocol', { status: 400 });
  }
  if (isBlockedHost(target.hostname)) {
    return new Response('Target host blocked', { status: 403 });
  }

  const headers = new Headers();
  for (const name of FORWARD_REQ_HEADERS) {
    const val = req.headers.get(name);
    if (val) headers.set(name, val);
  }
  if (!headers.has('user-agent')) {
    headers.set(
      'user-agent',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );
  }

  try {
    const upstream = await fetch(target.href, {
      method: req.method,
      headers,
      redirect: 'manual',
    });
    const resHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      if (!STRIP_RES_HEADERS.has(key.toLowerCase())) {
        resHeaders.set(key, value);
      }
    });
    resHeaders.set('cache-control', 'no-store');
    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    return new Response(`Upstream fetch failed: ${err instanceof Error ? err.message : String(err)}`, {
      status: 502,
    });
  }
}
