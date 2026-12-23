/*
  One place that turns a language into everything <head> needs: localized
  title and description, canonical + hreflang, Open Graph, Twitter and
  JSON-LD. Titles and descriptions come from META in i18n.js.
*/
import { SITE } from '../content.js';
import { META } from './i18n.js';
import { LANGS, localeOf } from './locales.js';

const KEYWORDS = "gops ai, game of pure strategy, goofspiel, psychological jujitsu, card game, AI opponent, BYOK AI";
const IMAGE_ALT = "GOPS AI — Game of Pure Strategy in the browser";

/** Absolute URL on the deployed site for an app-relative path. */
export function absoluteUrl(path = '/') {
  const clean = String(path).replace(/^\/+/, '');
  return clean ? `${SITE.url}/${clean}` : `${SITE.url}/`;
}

function localizedUrl(lang) {
  const locale = localeOf(lang);
  return absoluteUrl(locale.prefix ? `/${locale.prefix}/` : '/');
}

export function buildSeo(lang) {
  const locale = localeOf(lang);
  const meta = META[lang] || META.en;
  const title = meta.title;
  const description = meta.desc;
  const socialDescription = description;
  const twitterDescription = description;
  const canonical = localizedUrl(lang);

  const alternates = [
    ...LANGS.map((l) => ({ hreflang: l.hreflang, href: localizedUrl(l.code) })),
    { hreflang: 'x-default', href: localizedUrl('en') },
  ];

  const image = {
    url: absoluteUrl('/og-image.png'),
    width: 1200,
    height: 630,
    type: 'image/png',
    alt: IMAGE_ALT,
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    url: canonical,
    inLanguage: locale.hreflang,
    name: SITE.name,
    alternateName: "Game of Pure Strategy · Goofspiel",
    description: meta.jsonDesc || description,
    applicationCategory: "GameApplication",
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: [
        "13-round simultaneous bidding card game",
        "Built-in AI engine — no setup, key or network needed",
        "Optional OpenAI-compatible model via your own endpoint",
        "Every model bid validated against the cards it holds",
        "Twelve languages with a per-language page and selector",
        "Private by default — no backend and no tracking"
    ],
  };

  return {
    lang,
    htmlLang: locale.htmlLang,
    dir: locale.dir,
    title,
    description,
    keywords: KEYWORDS,
    author: SITE.author,
    robots: 'index, follow',
    canonical,
    alternates,
    siteName: SITE.author,
    ogLocale: locale.ogLocale,
    ogLocaleAlternates: LANGS.map((l) => l.ogLocale),
    ogDescription: socialDescription,
    twitterDescription,
    image,
    jsonLd,
  };
}
