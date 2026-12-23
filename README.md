# GOPS AI

GOPS — *Game of Pure Strategy*, also known as Goofspiel or Psychological
Jujitsu — in the browser. Thirteen prize cards are worth 1 to 13 points; each
round you and the AI bid one card from an identical A–K hand. The higher card
takes the prize, equal bids burn it, and the biggest point total after 13 rounds
wins.

**Live:** https://jctansg.github.io/gops-ai/

Built with Astro as a static site. No backend.

---

## Features

- **Built-in AI** — scores each candidate bid by how well it matches the prize
  value and what is left in both public hands. Works offline with no key.
- **Your own model** — connect any OpenAI-compatible `chat/completions`
  endpoint (OpenAI, OpenRouter, Groq, LM Studio, Ollama, vLLM…). The key is kept
  in `localStorage` and sent only to the endpoint you enter.
- **A model cannot cheat** — its JSON reply is parsed tolerantly, then checked
  against the cards it still holds. An illegal or unreachable reply is retried
  and finally falls back to the built-in engine.
- **Twelve languages**, each with its own HTML file, `hreflang`, `og:locale`
  and JSON-LD `inLanguage`, plus a header selector. Arabic renders as `dir="rtl"`.
- **PWA** — installable manifest, SVG icon, offline service worker and a
  1200×630 social image.
- **Mobile log drawer** — at the single-column breakpoint the round log is
  hidden; the list icon at the right end of the AI-holds row reveals it and
  toggles it back. On desktop the log sits beside the round panel as before.
- **Shared chrome** — header share button and footer share/contact/GitHub
  icons. Sharing uses `navigator.share` with a clipboard fallback.

---

## Requirements
- Node.js `>=22.23.4`
- npm

## Commands
Run these from the project root:

```sh
npm install
npm run dev       # local dev server at localhost:4321/gops-ai/
npm run build     # production build into dist/
npm run preview   # preview dist/ locally
npm run astro ... # run Astro CLI commands
```

The deployable site is the `dist/` directory. It is deployed at `https://jctansg.github.io/gops-ai/`, so `astro.config.mjs` sets `site` and `base`.

## Languages
English lives at `/`; the other 11 languages get their own routes (`/zh/`, `/hi/`, `/es/`, `/fr/`, `/id/`, `/pt/`, `/ru/`, `/ar/`, `/ja/`, `/ko/`, `/vi/`). `vn` is the internal code; it maps to the ISO `vi` prefix. Pick a language in the topbar to switch. Arabic renders right-to-left.

## Project structure
```text
src/
├── pageComponents/   Page body (Gops.astro)
├── layouts/          Base HTML document and head metadata
├── lib/              i18n dictionaries + META copy, locale helpers, SEO, sitemap
├── pages/            Routes (/ and /[locale]/), 404 and sitemap.xml endpoint
├── scripts/          Vanilla client entrypoint (app.js)
└── styles/           Global CSS
public/
├── icon.svg
├── og-image.png
├── manifest.webmanifest
└── sw.js             Service worker (PWA offline cache)
```

## Updating content
- Site identity and canonical URL: `SITE` in `src/content.js`
- Languages and URL prefixes: `src/lib/locales.js`
- Translations: `STR` in `src/lib/i18n.js`; head copy: `META` in the same file
- Page copy and markup: `src/pageComponents/Gops.astro`
- Game logic, engine and prompts: `src/scripts/app.js`

## Deployment
1. Run `npm run build`.
2. Upload the contents of `dist/` to the static host.
3. Confirm `SITE.url` in `src/content.js` and `base` in `astro.config.mjs` match the final public URL.

## License
MIT
