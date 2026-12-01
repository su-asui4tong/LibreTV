/**
 * Optional HTTP relay for upstream requests (works on both Cloudflare Workers and Node.js).
 *
 * Unlike HTTPS_PROXY (which relies on Node/undici ProxyAgent and is unavailable on
 * Cloudflare Workers), an HTTP relay rewrites outbound fetch URLs to a deploy-configured
 * relay endpoint (e.g. a Hong Kong / Singapore VPS or Worker):
 *   UPSTREAM_RELAY_URL=https://relay.example.com/?url=
 *   UPSTREAM_RELAY_URL=https://relay.example.com/proxy?url={url}
 *
 * Optional:
 *   UPSTREAM_RELAY_HOSTS=ffzy5.tv,.bfzyapi.com   (only relay matching hosts; unset or * = all)
 *   UPSTREAM_RELAY_SECRET=shared-secret          (sent as X-Relay-Secret header)
 *
 * SSRF note: callers MUST validate the original target URL with checkUpstreamAllowed /
 * checkLiveUrlAllowed BEFORE calling rewriteForUpstreamRelay.
 */

export interface RelayedRequest {
  url: string;
  headers?: HeadersInit;
  relayed: boolean;
}

export function getUpstreamRelayTemplate(): string | null {
  const raw = process.env.UPSTREAM_RELAY_URL?.trim();
  if (!raw) return null;
  const sample = raw.includes('{url}')
    ? raw.replace('{url}', encodeURIComponent('https://example.com/'))
    : `${raw}${encodeURIComponent('https://example.com/')}`;
  try {
    const parsed = new URL(sample);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return raw;
  } catch {
    return null;
  }
}

function getRelayOrigin(template: string): string | null {
  const sample = template.includes('{url}')
    ? template.replace('{url}', encodeURIComponent('https://example.com/'))
    : `${template}${encodeURIComponent('https://example.com/')}`;
  try {
    return new URL(sample).origin;
  } catch {
    return null;
  }
}

export function matchesRelayHost(hostname: string): boolean {
  const raw = process.env.UPSTREAM_RELAY_HOSTS?.trim();
  if (!raw) return true;
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  for (const entry of raw.split(/[,\s]+/)) {
    const item = entry.trim().toLowerCase();
    if (!item) continue;
    if (item === '*') return true;
    const bare = item.startsWith('.') ? item.slice(1) : item;
    if (host === bare || host.endsWith(`.${bare}`)) return true;
  }
  return false;
}

export function shouldUseUpstreamRelay(targetUrl: string): boolean {
  const template = getUpstreamRelayTemplate();
  if (!template) return false;
  let target: URL;
  try {
    target = new URL(targetUrl);
  } catch {
    return false;
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  const relayOrigin = getRelayOrigin(template);
  if (relayOrigin && target.origin === relayOrigin) return false;
  return matchesRelayHost(target.hostname);
}

export function rewriteForUpstreamRelay(
  targetUrl: string,
  headers?: HeadersInit
): RelayedRequest {
  const template = getUpstreamRelayTemplate();
  if (!template || !shouldUseUpstreamRelay(targetUrl)) {
    return { url: targetUrl, headers, relayed: false };
  }
  const encoded = encodeURIComponent(targetUrl);
  const url = template.includes('{url}')
    ? template.replace('{url}', encoded)
    : `${template}${encoded}`;

  const secret = process.env.UPSTREAM_RELAY_SECRET?.trim();
  if (!secret) {
    return { url, headers, relayed: true };
  }
  const nextHeaders = new Headers(headers);
  nextHeaders.set('X-Relay-Secret', secret);
  return { url, headers: nextHeaders, relayed: true };
}
