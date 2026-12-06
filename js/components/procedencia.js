/* procedencia.js — de qué fuente sale cada cifra o con qué método se estimó (encargo de Juan, 1-dic-2026).
 *
 * Lee data/procedencia/<tema>/<ENT>.json (build/v2/build_procedencia.py) bajo demanda a través de DataLoader.
 * El visor no estima nada: copia el código de la casilla (fuente si es observada, método si es estimada) y, en
 * totales y agregados, el reparto del volumen que ya viene sumado de las casillas. Si una casilla no trae fuente
 * ni método, dice «sin procedencia en la base».
 *
 * provHTML(opts) devuelve un <span> listo para el puntero o la tabla. Si el fichero aún no está en memoria, el
 * <span> sale con «cargando…» y se rellena solo al llegar el fichero (sin volver a pintar la vista).
 */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { t, tt, EN } from '../i18n.js';

const TEMAS = new Set(['agriculture', 'livestock', 'landuse', 'trade']);
const NOTA_SUMA = t('Reparto del volumen sumando lo que trae cada casilla; el visor no estima.');
const SIN_PROC = () => t('Sin procedencia en la base');
const _pend = new Map();   // clave -> {spec, short}

_injectStyle();

function _injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('prov-style')) return;
    const st = document.createElement('style');
    st.id = 'prov-style';
    st.textContent = `
.tooltip .tt-prov { display: block; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(247,241,230,.18);
  font-size: 11.5px; line-height: 1.4; color: rgba(247,241,230,.92); font-weight: 400; }
.tooltip .tt-prov + .tt-prov { margin-top: 3px; padding-top: 0; border-top: 0; }
.tt-prov .pv-k { font-weight: 700; }
.tooltip .tt-prov .pv-f { color: #cfe0a6; }
.tooltip .tt-prov .pv-m { color: #f0b23d; }
.tooltip .tt-prov .pv-n { color: #e0a35a; }
.tooltip .tt-prov .pv-nota { display: block; margin-top: 2px; font-size: 10.5px; opacity: .68; }
.tt-prov .pv-lic { font-weight: 700; color: #f0b23d; }
.data-table td.td-prov .pv-lic { color: #8c3a1d; }
.tooltip .tt-prov .pv-ser { display: block; }
.data-table td.td-prov { font-size: 12px; color: #6b5b49; max-width: 300px; line-height: 1.3; }
.data-table td.td-prov .pv-f { color: #5d6b3e; }
.data-table td.td-prov .pv-m { color: #8c3a1d; }
.data-table td.td-prov .pv-n { color: #8c3a1d; font-style: italic; }
`;
    document.head.appendChild(st);
}

function _esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* Qué casilla corresponde a lo que enseña la vista. null = la procedencia no aplica (bilateral, otros temas). */
export function provSpec({ ent, year, dataField, item = undefined }) {
    const tema = State.get('activeCategory');
    if (!TEMAS.has(tema) || !ent || year == null || !dataField) return null;
    const base = String(dataField).replace(/_GJ$/, '');
    if (base.startsWith('bilateral')) return null;
    let it = item === undefined ? State.get('cropItem') : item;
    if (!it || it === 'all') it = null;
    let campo = base;
    if (tema === 'landuse' && it) {            // en usos del suelo el «producto» es el uso
        campo = DataLoader.landuseFieldFromItemName(it);
        it = null;
    }
    if (tema === 'trade' && it) {              // el visor lee el producto en su lista; la balanza, en exportaciones
        campo = base === 'imports' ? 'imports' : 'exports';
    }
    return { tema, ent, campo, item: it, year: Number(year) };
}

function _lab(i) {
    const c = DataLoader.getProcedenciaCodigos()?.codigos?.[i];
    if (!c) return t('código desconocido');
    return (EN && c.en) || c.e || c.c || t('sin etiqueta');
}

/* Marca de licencia (Juan, LAT-PUB-02 A): «l» = b (se cita, no se redistribuye) o c (licencia sin decidir) */
function _lic(i) {
    return DataLoader.getProcedenciaCodigos()?.codigos?.[i]?.l || null;
}
const MARCA = { b: '†', c: '‡' };   // † se cita y no se redistribuye; ‡ licencia sin decidir
function _labM(i) { const l = _lic(i); return _lab(i) + (l ? ' ' + MARCA[l] : ''); }
function _notaLic(ls) {
    const L = DataLoader.getProcedenciaCodigos()?.licencias || {};
    return [...ls].sort().map(k => `${MARCA[k]} ${(EN && L[k + '_en']) || L[k] || ''}`).join(' ');
}

function _clase(i) {
    const c = DataLoader.getProcedenciaCodigos()?.codigos?.[i];
    if (!c) return 'n';
    if (c.k === 'r') return c.c === 'resto_metodos' ? 'm' : 'f';
    return c.k;
}

function _pct(pm) {
    if (pm > 0 && pm < 5) return tt('<1 %', '<1%');
    return `${Math.round(pm / 10)}${tt(' %', '%')}`;
}

/* Texto de una casilla. full: frase entera; short: para la tabla. */
function _texto(cell, short) {
    if (cell === undefined) return { html: `<span class="pv-n">${SIN_PROC()}</span>`, plain: SIN_PROC(), reparto: false };
    if (cell === null) return null;
    if (typeof cell === 'number') {
        const k = _clase(cell);
        const l = _esc(_lab(cell));
        if (k === 'f') {
            const li = _lic(cell);
            const m = li ? ` <span class="pv-lic" title="${_esc(_notaLic([li]))}">${MARCA[li]}</span>` : '';
            return { html: `<span class="pv-k pv-f">${t('De fuente:')}</span> ${l}${m}`, plain: `${t('De fuente:')} ${_labM(cell)}`, reparto: false, lic: li ? [li] : [] };
        }
        if (k === 'm') return { html: `<span class="pv-k pv-m">${short ? t('Est.:') : t('Estimado:')}</span> ${l}`, plain: `${t('Estimado:')} ${_lab(cell)}`, reparto: false };
        return { html: `<span class="pv-n">${SIN_PROC()}</span>`, plain: SIN_PROC(), reparto: false };
    }
    const g = { f: [], m: [], n: [] };
    for (let p = 0; p < cell.length; p += 2) g[_clase(cell[p])].push([cell[p], cell[p + 1]]);
    const sum = arr => arr.reduce((a, [, pm]) => a + pm, 0);
    const F = sum(g.f), M = sum(g.m), N = sum(g.n);
    const det = arr => arr.map(([i, pm]) => `${_labM(i)} ${_pct(pm)}`).join(', ');
    const lic = [...new Set(g.f.map(([i]) => _lic(i)).filter(Boolean))];
    const plain = [];
    const html = [];
    if (F > 0) {
        plain.push(`${t('{p} de fuente', { p: _pct(F) })} (${det(g.f)})`);
        html.push(`<span class="pv-k pv-f">${t('{p} de fuente', { p: _pct(F) })}</span> (${_esc(det(g.f))})`);
    }
    if (M > 0) {
        plain.push(`${t('{p} estimado', { p: _pct(M) })} (${det(g.m)})`);
        html.push(`<span class="pv-k pv-m">${t('{p} estimado', { p: _pct(M) })}</span> (${_esc(det(g.m))})`);
    }
    if (N > 0) {
        plain.push(t('{p} sin procedencia en la base', { p: _pct(N) }));
        html.push(`<span class="pv-n">${t('{p} sin procedencia en la base', { p: _pct(N) })}</span>`);
    }
    if (short) {
        const s = [];
        const prim = arr => (arr.length ? ` (${_esc(_labM(arr[0][0]))}${arr.length > 1 ? '…' : ''})` : '');
        if (F > 0) s.push(`<span class="pv-f">${t('{p} fuente', { p: _pct(F) })}</span>${prim(g.f)}`);
        if (M > 0) s.push(`<span class="pv-m">${t('{p} est.', { p: _pct(M) })}</span>${prim(g.m)}`);
        if (N > 0) s.push(`<span class="pv-n">${t('{p} sin proc.', { p: _pct(N) })}</span>`);
        return { html: s.join(' · '), plain: plain.join(' · '), reparto: true, lic };
    }
    return { html: html.join(' · '), plain: plain.join(' · '), reparto: true, lic };
}

function _render(spec, obj, short) {
    if (obj === null) return { html: `<span class="pv-n">${SIN_PROC()}</span>`, title: SIN_PROC() };
    let cell = DataLoader.procedenciaCelda(obj, spec.campo, spec.item, spec.year);
    // Rendimiento de agregados (y de regiones por producto): cociente del visor, se da la procedencia de sus dos partes
    if (cell === undefined && spec.campo === 'yield') {
        const p = _texto(DataLoader.procedenciaCelda(obj, 'production', spec.item, spec.year), short);
        const a = _texto(DataLoader.procedenciaCelda(obj, 'area', spec.item, spec.year), short);
        if (!p && !a) return null;
        const pp = p || { html: '—', plain: '—' };
        const aa = a || { html: '—', plain: '—' };
        const titulo = t('Rendimiento = producción / superficie. Producción: {p}. Superficie: {a}.', { p: pp.plain, a: aa.plain });
        if (short) return { html: `${t('Prod.:')} ${pp.html}<br>${t('Sup.:')} ${aa.html}`, title: titulo };
        const nota = (pp.reparto || aa.reparto) ? `<span class="pv-nota">${NOTA_SUMA}</span>` : '';
        return {
            html: `<span class="pv-ser">${t('Rendimiento = producción / superficie (cálculo del visor).')}</span>`
                + `<span class="pv-ser">${t('Producción:')} ${pp.html}</span><span class="pv-ser">${t('Superficie:')} ${aa.html}</span>${nota}`,
            title: titulo,
        };
    }
    const tx = _texto(cell, short);
    if (!tx) return null;
    const pre = (spec.tema === 'trade' && spec.campo === 'balance' && !spec.item)
        ? t('Balanza: procedencia de los flujos brutos (exportaciones + importaciones).') + ' ' : '';
    const nl = tx.lic?.length ? _notaLic(tx.lic) : '';
    const title = pre + tx.plain + (tx.reparto ? `. ${NOTA_SUMA}` : '') + (nl ? `${tx.reparto ? '' : '.'} ${nl}` : '');
    if (short) return { html: tx.html, title };
    const nota = (tx.reparto ? `<span class="pv-nota">${NOTA_SUMA}</span>` : '') + (nl ? `<span class="pv-nota pv-nota--lic">${_esc(nl)}</span>` : '');
    return { html: (pre ? `<span class="pv-ser">${_esc(pre.trim())}</span>` : '') + tx.html + nota, title };
}

function _clave(spec, short) {
    return [spec.tema, spec.ent, spec.campo, spec.item || '', spec.year, short ? 1 : 0].join('|');
}

function _rellena(clave) {
    const p = _pend.get(clave);
    if (!p) return;
    const obj = DataLoader.getProcedenciaSync(p.spec.tema, p.spec.ent);
    if (obj === undefined) return;
    _pend.delete(clave);
    const r = _render(p.spec, obj, p.short);
    const sel = `[data-prov-k="${(window.CSS && CSS.escape) ? CSS.escape(clave) : clave}"]`;
    document.querySelectorAll(sel).forEach(el => {
        if (!r) { el.remove(); return; }
        el.innerHTML = r.html;
        if (r.title) el.title = r.title;
        el.removeAttribute('data-prov-k');
    });
}

/**
 * opts: {ent, year, dataField, item?} (item undefined = el producto activo; null = total).
 * short: texto corto para la tabla. Devuelve '' si la procedencia no aplica a esta vista.
 */
export function provHTML(opts, { short = false } = {}) {
    const spec = provSpec(opts);
    if (!spec) return '';
    const obj = DataLoader.getProcedenciaSync(spec.tema, spec.ent);
    if (obj === undefined) {
        const clave = _clave(spec, short);
        _pend.set(clave, { spec, short });
        DataLoader.loadProcedencia(spec.tema, spec.ent).then(() => _rellena(clave));
        return `<span class="tt-prov" data-prov-k="${_esc(clave)}">${short ? '…' : t('Procedencia: cargando…')}</span>`;
    }
    const r = _render(spec, obj, short);
    if (!r) return '';
    return `<span class="tt-prov" title="${_esc(r.title || '')}">${r.html}</span>`;
}

/* ¿Hay procedencia para lo que enseña la vista? (para decidir si se pinta la columna de la tabla) */
export function provAplica(dataField) {
    return !!provSpec({ ent: 'latin_america', year: 2000, dataField })
        && (DataLoader.getMetadata()?.procedencia_ficheros || []).length > 0;
}

/* Para la descarga: procedencia en texto y marca de licencia de una casilla (fichero ya cargado con
   DataLoader.loadProcedencia; tema = el activo). item null = total. Devuelve null si no aplica o no está cargada. */
export function provFila({ ent, year, dataField, item = null }) {
    const spec = provSpec({ ent, year, dataField, item });
    if (!spec) return null;
    const obj = DataLoader.getProcedenciaSync(spec.tema, spec.ent);
    if (!obj) return null;
    const celda = c => _texto(DataLoader.procedenciaCelda(obj, c, spec.item, spec.year), false);
    let tx = celda(spec.campo);
    if (DataLoader.procedenciaCelda(obj, spec.campo, spec.item, spec.year) === undefined && spec.campo === 'yield') {
        const p = celda('production'), a = celda('area');
        tx = { plain: t('Rendimiento = producción / superficie. Producción: {p}. Superficie: {a}.', { p: p?.plain || '—', a: a?.plain || '—' }),
            lic: [...new Set([...(p?.lic || []), ...(a?.lic || [])])] };
    }
    if (!tx) return null;
    return { texto: tx.plain, marca: (tx.lic || []).join(';') };
}
