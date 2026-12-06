/* i18n.js — Versión española e inglesa del atlas (Juan, 1-dic-2026: «quiero versión española e inglesa»).

   Cómo funciona:
   - El idioma sale de ?lang=es|en en la dirección; si no viene, del último elegido (localStorage); si no, español.
   - La clave de cada texto es el propio texto en español: t('Cultivos') → 'Crops' en inglés. Si falta la traducción,
     sale el español (nunca un hueco ni una clave interna) y, en inglés, queda apuntado en window.__i18nFaltan para
     las pruebas.
   - Los diccionarios ingleses van por zona en js/i18n/en_*.js (cada uno exporta un objeto { 'texto es': 'text en' })
     y se suman aquí. La portada (script clásico, no módulo) lleva el suyo en portada/v2/i18n_en.js.
   - Plantillas: t('{n} países', { n: 19 }) → '19 countries'. Las llaves se rellenan después de traducir.
   - HTML estático: data-t (texto), data-t-title, data-t-aria, data-t-placeholder; traducirDOM() usa el texto español
     que ya tiene el elemento como clave.
   - Los nombres de productos y socios: en inglés, el nombre original de la base (que ya está en inglés) acortado;
     en español, las etiquetas de utils.js.
   Las cifras no se traducen: son las mismas en los dos idiomas; solo cambia el formato (1.234,5 / 1,234.5). */

import EN_APP from './i18n/en_app.js';
import EN_TREND from './i18n/en_trend.js';
import EN_VIEWS from './i18n/en_views.js';
import EN_CORE from './i18n/en_core.js';
import EN_WIKI from './i18n/en_wiki.js';

const IDIOMAS = ['es', 'en'];

function _leerIdioma() {
    try {
        const q = new URLSearchParams(location.search).get('lang');
        if (IDIOMAS.includes(q)) { localStorage.setItem('atlas_lang', q); return q; }
        const g = localStorage.getItem('atlas_lang');
        if (IDIOMAS.includes(g)) return g;
    } catch (e) { /* sin localStorage: español */ }
    return 'es';
}

export const LANG = _leerIdioma();
export const EN = LANG === 'en';
export const LOCALE = EN ? 'en-GB' : 'es-ES';

const DICT = new Map();
for (const d of [EN_CORE, EN_APP, EN_TREND, EN_VIEWS, EN_WIKI]) {
    for (const [k, v] of Object.entries(d || {})) if (v) DICT.set(k, v);
}

const _faltan = new Set();
if (EN && typeof window !== 'undefined') window.__i18nFaltan = _faltan;

function _rellena(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
}

/** Traduce un texto español. Con vars, rellena {clave}. */
export function t(es, vars) {
    if (es == null) return '';
    const s = String(es);
    if (!EN || !s.trim()) return _rellena(s, vars);
    const en = DICT.get(s) ?? DICT.get(s.trim());
    if (en == null) { _faltan.add(s); return _rellena(s, vars); }
    return _rellena(en, vars);
}

/** Elige entre dos textos ya escritos en cada idioma (para frases con mucha cifra dentro). */
export const tt = (es, en) => (EN ? en : es);

/** Número con el formato del idioma. */
export function num(v, opts) {
    return Number(v).toLocaleString(LOCALE, opts);
}

/** Traduce el HTML estático marcado con data-t*. */
export function traducirDOM(root = document) {
    document.documentElement.lang = LANG;
    if (!EN) return;
    root.querySelectorAll('[data-t]').forEach(el => {
        const k = el.getAttribute('data-t') || el.textContent.trim();
        el.textContent = t(k);
    });
    root.querySelectorAll('[data-t-html]').forEach(el => {
        const k = el.getAttribute('data-t-html') || el.innerHTML.trim();
        el.innerHTML = t(k);
    });
    for (const [attr, name] of [['data-t-title', 'title'], ['data-t-aria', 'aria-label'], ['data-t-placeholder', 'placeholder']]) {
        root.querySelectorAll(`[${attr}]`).forEach(el => {
            const k = el.getAttribute(attr) || el.getAttribute(name) || '';
            el.setAttribute(name, t(k));
        });
    }
}

/** Cambia de idioma conservando la vista (#…) y recargando. */
export function cambiarIdioma(l) {
    if (!IDIOMAS.includes(l) || l === LANG) return;
    try { localStorage.setItem('atlas_lang', l); } catch (e) { /* nada */ }
    const u = new URL(location.href);
    u.searchParams.set('lang', l);
    location.href = u.toString();
}

/** Botón ES · EN para las barras. Devuelve HTML; el clic lo engancha engancharIdioma(). */
export function selectorIdiomaHTML(clase = 'lang-switch') {
    return `<span class="${clase}" role="group" aria-label="${EN ? 'Language' : 'Idioma'}">` +
        IDIOMAS.map(l => `<button type="button" data-lang="${l}" class="${l === LANG ? 'on' : ''}" aria-pressed="${l === LANG}">${l.toUpperCase()}</button>`).join('') +
        '</span>';
}

export function engancharIdioma(root = document) {
    root.addEventListener('click', e => {
        const b = e.target.closest('[data-lang]');
        if (b) { e.preventDefault(); cambiarIdioma(b.dataset.lang); }
    });
}

export default { LANG, EN, LOCALE, t, tt, num, traducirDOM, cambiarIdioma, selectorIdiomaHTML, engancharIdioma };
