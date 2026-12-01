# LibreTV Hong Kong Relay (Vercel Edge `hkg1`)

Minimal HTTP relay pinned to **Hong Kong (`hkg1`)** for LibreTV's `UPSTREAM_RELAY_URL`, allowing US-based LibreTV deployments (Cloudflare Workers or local) to reach Asia-only VOD CDNs.

## 1-Click Deploy on Vercel (Free Hobby Plan)

1. Open:
   https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fsu-asui4tong%2FLibreTV&root-directory=relay&env=RELAY_SECRET&project-name=libretv-hk-relay
2. Set `RELAY_SECRET` to a random password (e.g. `openssl rand -hex 16`).
3. Click **Deploy**. You'll get a URL like `https://libretv-hk-relay.vercel.app`.

## Connect to LibreTV (Cloudflare Workers or `.env`)

Set these environment variables on LibreTV:

```env
UPSTREAM_RELAY_URL=https://libretv-hk-relay.vercel.app/?url=
UPSTREAM_RELAY_SECRET=<same RELAY_SECRET>
```

Optionally limit relaying only to US-blocked domains (faster for sources that already work directly):

```env
UPSTREAM_RELAY_HOSTS=bfzyapi.com,.bvvvvvvvvv1f.com,api.wujinapi.me,api.wujinapi.net,.ppqrrs.com,ffzy5.tv,ffzy1.tv,api.ffzyapi.com,haohuazy.com,hhzyapi.com,.hhuus.com,jszyapi.com,huyazy.net,huyaapi.com,subocaiji.com
```
