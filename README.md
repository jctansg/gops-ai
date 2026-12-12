# GOPS AI

GOPS — *Game of Pure Strategy*, also known as Goofspiel or Psychological
Jujitsu — in the browser. Thirteen prize cards are worth 1 to 13 points; each
round you and the AI bid one card from an identical A–K hand. The higher card
takes the prize, equal bids burn it, and the biggest point total after 13 rounds
wins.

**Live:** https://jctansg.github.io/gops-ai/

No build step, no framework, no backend. The folder is deployed as-is.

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

## Files

```
gops-ai/
├── index.html            English page
├── zh.html … vn.html     the other eleven languages
├── app.js                rules, engine, model bridge, rendering, page wiring
├── i18n.js               LANGS, META and the twelve string dictionaries
├── style.css             all styling, including RTL overrides
├── icon.svg              manifest icon
├── manifest.webmanifest  install metadata
├── sw.js                 offline app-shell cache
└── og-image.png          social preview
```

Every page is a standalone static file. Its `<head>` copy and language metadata
are written into the file; visible strings come from `i18n.js` at runtime. `app.js`
is structured in the order a round takes through the code — helpers, model
settings, prompt/parsing, built-in engine, state, rendering, flow, settings sheet,
page chrome, then wiring. JSDoc blocks and inline comments explain the
non-obvious logic (especially the settling flag in `render()` and the pre-bid
hand sent to the model).

---

## Run locally

ES modules do not load over `file://`, so serve the directory:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/gops-ai/
```

The contact form posts to a fixed endpoint that only accepts requests from the
GitHub Pages origin; local previews show its error state by design.
