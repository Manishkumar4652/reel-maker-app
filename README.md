# MemoryReel Studio

Browser-based 25-second 9:16 photo Reel & Shorts creator. Users upload up to 10 photos, arrange their sequence, choose background music, preview live, and export a 720x1280 MP4 directly in their browser.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

Build output is generated in `dist/`.

## Deploy to Vercel / Netlify / Cloudflare Pages

- **Root Directory:** `.` (if pushing `reel-maker-app` as repo root) or `reel-maker-app`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
