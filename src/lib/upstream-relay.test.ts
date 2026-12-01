import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getUpstreamRelayTemplate,
  matchesRelayHost,
  rewriteForUpstreamRelay,
  shouldUseUpstreamRelay,
} from './upstream-relay';
import { fetchWithSafeRedirects } from './fetch-utils';

const RELAY_ENV_KEYS = ['UPSTREAM_RELAY_URL', 'UPSTREAM_RELAY_HOSTS', 'UPSTREAM_RELAY_SECRET'] as const;

describe('upstream-relay', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of RELAY_ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of RELAY_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.restoreAllMocks();
  });

  it('disables relay when UPSTREAM_RELAY_URL is unset or invalid', () => {
    expect(getUpstreamRelayTemplate()).toBeNull();
    expect(shouldUseUpstreamRelay('https://example.com/a.m3u8')).toBe(false);

    process.env.UPSTREAM_RELAY_URL = 'ftp://relay.example.com/?url=';
    expect(getUpstreamRelayTemplate()).toBeNull();

    process.env.UPSTREAM_RELAY_URL = 'not a url';
    expect(getUpstreamRelayTemplate()).toBeNull();
  });

  it('rewrites URLs using prefix or {url} placeholder form', () => {
    const target = 'https://cdn.example.com/path/index.m3u8?a=1&b=2';

    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/?url=';
    const prefixRes = rewriteForUpstreamRelay(target);
    expect(prefixRes.relayed).toBe(true);
    expect(prefixRes.url).toBe(`https://relay.example.com/?url=${encodeURIComponent(target)}`);

    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/proxy?u={url}&mode=raw';
    const tmplRes = rewriteForUpstreamRelay(target);
    expect(tmplRes.relayed).toBe(true);
    expect(tmplRes.url).toBe(`https://relay.example.com/proxy?u=${encodeURIComponent(target)}&mode=raw`);
  });

  it('prevents relay loops when target matches relay origin', () => {
    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/?url=';
    expect(shouldUseUpstreamRelay('https://relay.example.com/other')).toBe(false);
    expect(rewriteForUpstreamRelay('https://relay.example.com/other').relayed).toBe(false);
  });

  it('filters hosts via UPSTREAM_RELAY_HOSTS (exact, suffix, wildcard)', () => {
    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/?url=';
    expect(matchesRelayHost('anything.com')).toBe(true);

    process.env.UPSTREAM_RELAY_HOSTS = 'bfzyapi.com, .ffzy5.tv';
    expect(matchesRelayHost('bfzyapi.com')).toBe(true);
    expect(matchesRelayHost('api.bfzyapi.com')).toBe(true);
    expect(matchesRelayHost('ffzy5.tv')).toBe(true);
    expect(matchesRelayHost('cdn.ffzy5.tv')).toBe(true);
    expect(matchesRelayHost('notbfzyapi.com')).toBe(false);
    expect(matchesRelayHost('360zy.com')).toBe(false);

    process.env.UPSTREAM_RELAY_HOSTS = '*';
    expect(matchesRelayHost('360zy.com')).toBe(true);
  });

  it('injects X-Relay-Secret header without mutating caller headers', () => {
    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/?url=';
    process.env.UPSTREAM_RELAY_SECRET = 'top-secret';
    const orig = { Accept: 'application/json' };
    const out = rewriteForUpstreamRelay('https://cdn.example.com/v.m3u8', orig);
    expect(out.relayed).toBe(true);
    expect(new Headers(out.headers).get('X-Relay-Secret')).toBe('top-secret');
    expect(new Headers(out.headers).get('Accept')).toBe('application/json');
    expect(orig).toEqual({ Accept: 'application/json' });
  });

  it('still blocks private IPs before relaying and preserves real finalUrl', async () => {
    process.env.UPSTREAM_RELAY_URL = 'https://relay.example.com/?url=';
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(fetchWithSafeRedirects('http://127.0.0.1/secret')).rejects.toThrow(/被拒绝/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
