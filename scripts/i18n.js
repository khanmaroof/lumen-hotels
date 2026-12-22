/*
 * Languages: English at the site root, German under /de/, French under /fr/. Every translated
 * page mirrors the English path (/offers/spring-spa-weekend => /de/offers/spring-spa-weekend),
 * and each locale has its own /<locale>/nav and /<locale>/footer fragments.
 * This module has no dependencies, so every block and script can import it.
 *
 * To add a locale: add it to LOCALES and to every entry of STRINGS, publish its pages and
 * fragments under /<locale>/, and add the locale to the hreflang / language switcher logic
 * (both read LOCALES, so nothing else changes).
 */

export const DEFAULT_LOCALE = 'en';

export const LOCALES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
];

const LOCALE_RE = /^\/(de|fr)(?=\/|$)/;

const STRINGS = {
  en: {
    'nav.main': 'Main',
    'nav.open': 'Open navigation',
    'nav.close': 'Close navigation',
    'lang.label': 'Language',
    'listing.offer': 'View offer',
    'listing.hotel': 'Explore hotel',
    'listing.story': 'Read story',
    'gallery.label': 'Image gallery',
    'gallery.close': 'Close gallery',
    'gallery.prev': 'Previous image',
    'gallery.next': 'Next image',
    'gallery.enlarge': 'Enlarge image: {label}',
    'gallery.image': 'image {n}',
    'facts.map': 'View on map',
    'facts.newTab': ' (opens in a new tab)',
    'error.title': 'Page not found',
    'error.message': 'Page Not Found',
    'error.home': 'Go home',
    'error.back': 'Go back',
  },
  de: {
    'nav.main': 'Hauptnavigation',
    'nav.open': 'Navigation öffnen',
    'nav.close': 'Navigation schließen',
    'lang.label': 'Sprache',
    'listing.offer': 'Angebot ansehen',
    'listing.hotel': 'Hotel entdecken',
    'listing.story': 'Geschichte lesen',
    'gallery.label': 'Bildergalerie',
    'gallery.close': 'Galerie schließen',
    'gallery.prev': 'Vorheriges Bild',
    'gallery.next': 'Nächstes Bild',
    'gallery.enlarge': 'Bild vergrößern: {label}',
    'gallery.image': 'Bild {n}',
    'facts.map': 'Auf der Karte ansehen',
    'facts.newTab': ' (öffnet in einem neuen Tab)',
    'error.title': 'Seite nicht gefunden',
    'error.message': 'Seite nicht gefunden',
    'error.home': 'Zur Startseite',
    'error.back': 'Zurück',
  },
  fr: {
    'nav.main': 'Navigation principale',
    'nav.open': 'Ouvrir la navigation',
    'nav.close': 'Fermer la navigation',
    'lang.label': 'Langue',
    'listing.offer': 'Voir l’offre',
    'listing.hotel': 'Découvrir l’hôtel',
    'listing.story': 'Lire l’article',
    'gallery.label': 'Galerie d’images',
    'gallery.close': 'Fermer la galerie',
    'gallery.prev': 'Image précédente',
    'gallery.next': 'Image suivante',
    'gallery.enlarge': 'Agrandir l’image : {label}',
    'gallery.image': 'image {n}',
    'facts.map': 'Voir sur la carte',
    'facts.newTab': ' (s’ouvre dans un nouvel onglet)',
    'error.title': 'Page introuvable',
    'error.message': 'Page introuvable',
    'error.home': 'Retour à l’accueil',
    'error.back': 'Retour',
  },
};

/**
 * Tells the locale a path belongs to.
 * @param {string} path A site path
 * @returns {string} en, de or fr
 */
export function localeOf(path) {
  const match = String(path || '').match(LOCALE_RE);
  return match ? match[1] : DEFAULT_LOCALE;
}

/**
 * @returns {string} The locale of the current page
 */
export function getLocale() {
  return localeOf(window.location.pathname);
}

/**
 * @param {string} [locale] Defaults to the current locale
 * @returns {string} '' for English, otherwise '/de' or '/fr'
 */
export function localePrefix(locale = getLocale()) {
  return locale === DEFAULT_LOCALE ? '' : `/${locale}`;
}

/**
 * Removes the locale prefix: /de/offers/x => /offers/x, /de and /de/ => /.
 * @param {string} path A site path
 * @returns {string} The English path
 */
export function stripLocale(path) {
  return String(path || '/').replace(LOCALE_RE, '') || '/';
}

/**
 * Puts a path (of any locale) into a locale: ('/offers/x', 'de') => '/de/offers/x',
 * ('/de/', 'en') => '/'.
 * @param {string} path A site path
 * @param {string} [locale] Defaults to the current locale
 * @returns {string} The localized path
 */
export function localizePath(path, locale = getLocale()) {
  const bare = stripLocale(path);
  const prefix = localePrefix(locale);
  if (!prefix) return bare;
  return bare === '/' ? `${prefix}/` : `${prefix}${bare}`;
}

/**
 * Normalises a path for comparisons: no query, hash, `.html` or trailing slash.
 * @param {string} path A site path
 * @returns {string} The normalised path ('/' for the home page)
 */
export function normalisePath(path) {
  return (path || '').split(/[?#]/)[0].replace(/\.html$/, '').replace(/\/+$/, '') || '/';
}

/**
 * Finds the pages that exist in each locale for the page at `path`, using index rows.
 * @param {object[]} rows Rows of /query-index.json
 * @param {string} path Path of any locale
 * @returns {Object<string, string>} locale code => path, only for locales with a page
 */
export function findTranslations(rows, path) {
  const known = new Set(rows.filter((row) => row && typeof row.path === 'string')
    .map((row) => normalisePath(row.path)));
  const found = {};
  LOCALES.forEach(({ code }) => {
    const target = localizePath(path, code);
    if (known.has(normalisePath(target))) found[code] = target;
  });
  return found;
}

/**
 * Returns a UI string of the current locale, English when it is missing.
 * @param {string} key The string key
 * @param {Object<string, string|number>} [vars] Values for `{name}` placeholders
 * @returns {string} The string
 */
export function t(key, vars = {}) {
  const dict = STRINGS[getLocale()] || STRINGS[DEFAULT_LOCALE];
  const text = dict[key] ?? STRINGS[DEFAULT_LOCALE][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? vars[name] : m));
}
