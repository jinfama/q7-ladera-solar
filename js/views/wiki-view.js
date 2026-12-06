/* wiki-view.js · «Metodología» país a país (antes «Fuentes por país»; Juan, 1-dic-2026): fuentes, deduplicación y relleno.

   Por país y variable clave: de qué fuentes salen las cifras y para qué años, cuánto pesa cada producto
   («x cultivos suman el 80 %»), cómo se rellenaron los huecos y ejemplos de dónde sale cada dato.

   Datos: data/wiki/<ISO3>.json, que build/v2/build_wiki_fichas.py saca de las fichas por país de la capataz de
   LATAM (fuentes_por_pais, cobertura_cultivo, relleno, ejemplos_fuente y el texto de cada ficha). Hoy son sus
   tablas de prueba: banda PROTOTIPO hasta que se publiquen con la 1.11 en el contrato. El visor no calcula nada:
   solo dibuja lo que traen esas tablas.

   Inglés (?lang=en): los textos propios de la página pasan por tx(); los que vienen de la base llevan su gemelo inglés
   (doc.en, v.en, campo_en) y, si aún no existe, sale el español tal cual. */

import { COUNTRIES, CAT_COLORS, fmt, shortItemLabel } from '../utils.js?v=20260908b';
import { showTooltip, hideTooltip } from '../components/tooltip.js?v=20260908b';
import { MODO } from '../modo.js';
import { htmlPicto } from '../pictos/latam.js';
import { t as tx, EN, LOCALE, num } from '../i18n.js';

const BASE = 'data/wiki/';
const _cache = new Map();
let _el = null;
let _iso = null;
let _var = 'cultivos_produccion';
let _medida = 'volumen';   // relleno: por volumen o por casillas
let _indice = null;
let _cand = null;          // deduplicación: fuente candidata elegida por el lector
let _doc = null;
let _prod = null;          // deduplicación: producto|tramo abierto
let _ajTipo = null;        // ajustes: tipo abierto
let _ajTodos = false;
let _serieOn = null;
let _prodCerrado = false;       // deduplicación: fuentes que se ven en el gráfico de casillas
let _cob = null;                // cobertura y fiabilidad (data/wiki/cobertura.json, de la base)
let _cobDom = null;             // dominio elegido en esa sección

// Ayudantes de idioma: L(obj, campo) coge obj.en[campo] (textos de la ficha, del año o de la variable) y
// L2(obj, campo) el gemelo campo_en (filas de tablas); sin inglés, el español.
const L = (o, c) => (EN && o?.en?.[c] != null) ? o.en[c] : o?.[c];
const L2 = (o, c) => (EN && o?.[c + '_en'] != null) ? o[c + '_en'] : o?.[c];
const PC = EN ? '%' : ' %';
// unidades y tramos que se pintan (las claves de datos siguen en español)
const unid = u => (u === 'cabezas' || /^t \(/.test(String(u || ''))) ? tx(u) : u;
const ORDEN_TRAMO = { 'antes de 1900': 0, '1900-1960': 1, '1961-2023': 2 };
const tramoTxt = s => EN ? String(s ?? '').replace(/^antes de /, tx('antes de ')) : s;
const mTxt = m => tx(m);   // cultivos, ganado, comercio
// «850.200 t» (formato español de la base) → «850,200 t» en inglés
const valorTxt = s => {
    s = String(s ?? '');
    if (!EN) return s;
    const m = s.match(/^(-?[\d.]+(?:,\d+)?)(.*)$/);
    if (!m) return s;
    const n = m[1].replace(/\./g, '\u0000').replace(',', '.').replace(/\u0000/g, ',');
    const k = m[2].trim();
    return n + ((k === 'cabezas' || /^t de producción/.test(k)) ? ' ' + tx(k) : m[2]);
};
const ajMetodo = () => (EN && _indice?.ajustes_metodo_en?.length) ? _indice.ajustes_metodo_en : (_indice?.ajustes_metodo || []);

// Juan (1-dic-2026): «nada de referencia interna» para el gran público: rutas, ficheros, ids de decisión, reglas en
// clave. Se quitan del texto de la base al pintar; lo correcto es que la base mande versiones públicas (pedido).
const INTERNO = /\.(py|R|csv|ya?ml|md|qmd|parquet|xlsx?)\b|D-[A-Z0-9]+-\d+|rule_id|source_id|FUENTES|coordinador|workflow|\b[A-Z]{1,3}\d\b|:\d+\b|tabla_v\d+|^ver motivo|^see reason|^finding [A-Z]\d|^hallazgo [A-Z]\d/;
function publico(s) {
    let x = String(s ?? '').replace(/`/g, '');
    for (let k = 0; k < 3; k++) x = x.replace(/\s*\(([^()]*)\)/g, (m, dentro) => INTERNO.test(dentro) ? '' : m);
    return x.replace(/,?\s*(?:rango|range) [\d.,]+/g, '').replace(/\s*\(?\b(?:regla|rule) [A-Z]+\d*\)?/g, '')
        .replace(/\s{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1').replace(/;\s*\./g, '.').trim();
}
const _ref = id => _indice?.referencias?.[id] || null;
// Una casilla con dos referencias de la misma obra llega como «X;X» (dos páginas o ediciones): es una sola fuente
// (Juan, 3-dic-2026: «pones iia+iia… es una sola fuente, no?»). Ids y etiquetas, sin repetir.
// Y una obra o serie es una sola fuente aunque tenga varias ediciones (Juan: «Censo agrícola-ejidal… son la misma fuente
// y lo pones en dos años!… así en todos»): lo dice la base con «obra» en referencias; sin ella, cada id es su obra.
const rawIds = id => [...new Set(String(id ?? '').split(';').map(s => s.trim().split('~')[0]).filter(Boolean))];   // «obra~c»: la misma obra, otra licencia
const obraDe = s => _ref(s)?.obra || s;
const idsDe = id => [...new Set(rawIds(id).flatMap(s => String(obraDe(s)).split(';')))];   // un código puede ser de dos obras (FAO + IIA)
let _obraRefs = null;
const _obraRef = o => {
    if (!_obraRefs) { _obraRefs = new Map(); Object.values(_indice?.referencias || {}).forEach(r => { if (r?.obra && r.obra_etiqueta && !_obraRefs.has(r.obra)) _obraRefs.set(r.obra, r); }); }
    return _obraRefs.get(o) || null;
};
const etq = id => !id ? '' : [...new Set(idsDe(id).map(o => L2(_obraRef(o), 'obra_etiqueta') || L2(_ref(o), 'etiqueta') || o))].join(' + ');
const cita = id => !id ? '' : [...new Set(rawIds(id).map(s => L2(_ref(s), 'cita')).filter(Boolean))].join(' · ');
const MODULO = { cultivos_produccion: 'cultivos', cultivos_superficie: 'cultivos', cultivos_rendimiento: 'cultivos',
    ganado_cabezas: 'ganado', ganado_produccion: 'ganado', comercio_directo: 'comercio' };
const REF_TIPO_CORTO = { impreso_pdf: tx('página del PDF'), impreso_pdf_tabla: tx('PDF de la tabla'), impreso_pdf_pagina_sin_confirmar: tx('página sin confirmar'),
    excel_hoja_celda: tx('hoja y celda'), digital_base: tx('base digital'), sin_referencia_por_casilla: tx('sin referencia aún') };
// nombre del producto: en español, el rótulo del visor si lo hay y si no el de la base; en inglés, el original de la base acortado
const nomProd = e => {
    const s = shortItemLabel(e.producto);
    if (EN) return s || e.producto_es || '';
    return s !== e.producto ? s : (e.producto_es || s);
};
// producto de «The making of», que la base da solo en español
const prodMO = p => EN ? tx(p) : p;
const PEND = txt => `<p class="wk-pend"><b>${tx('Pendiente de la base')}</b> ${txt}</p>`;

const VARS = [
    ['cultivos_produccion', tx('Producción'), tx('Cultivos')],
    ['cultivos_superficie', tx('Superficie'), tx('Cultivos')],
    ['cultivos_rendimiento', tx('Rendimiento'), tx('Cultivos')],
    ['ganado_cabezas', tx('Cabezas'), tx('Ganado')],
    ['ganado_produccion', tx('Producción animal'), tx('Ganado')],
    ['usos_suelo', tx('Usos'), tx('Suelo')],
    ['comercio_directo', tx('Directo'), tx('Comercio')],
];
// color de cada clase de relleno (las etiquetas son las de la capataz)
const METODO_COLOR = [
    [/cifra impresa en la fuente|impreso y trazado|producción y superficie observadas/i, '#7d8a5c'],
    [/reparto desde un total de referencia/i, '#6f98a0'],
    [/reparto/i, '#a3b07a'],
    [/Felipe/, '#b98a3e'],
    [/convertid/i, '#9a6fa0'],
    [/solo la producci|solo la superficie/i, '#c7a55a'],
    [/log-lineal/i, '#e0b75c'],
    [/interpolaci/i, '#d39a2c'],
    [/hacia delante/i, '#c0552e'],
    [/hacia atr/i, '#d77a5b'],
    [/proxy|tendencia de un indicador/i, '#8c3a1d'],
    [/derivad/i, '#4f7f8c'],
    [/LUH2|modelad/i, '#3f6e78'],
    [/ninguna de las dos/i, '#6c3216'],
    [/correcci[oó]n manual/i, '#6b5b49'],
    [/cero/i, '#cfc4b2'],
];
const colorMetodo = m => (METODO_COLOR.find(([r]) => r.test(m)) || [null, '#a99a86'])[1];
const ORDEN_CLASE = { observado: 0, observado_convertido: 1, estimado: 2, sin_dato: 3 };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pctTxt = (x, d = 1) => `${Number(x).toLocaleString(LOCALE, { maximumFractionDigits: d })}${PC}`;
const nombrePais = iso => COUNTRIES[iso]?.name || iso;

async function _json(nombre) {
    const url = BASE + nombre;
    if (_cache.has(url)) return _cache.get(url);
    try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) return null;
        const j = await r.json();
        _cache.set(url, j);
        return j;
    } catch (e) { return null; }
}

export function initWikiView() {
    _el = document.getElementById('wiki-container');
    if (!_el) return;
    _el.addEventListener('click', ev => {
        const p = ev.target.closest('[data-wiki-pais]');
        if (p) { _iso = p.dataset.wikiPais; _cand = null; _prod = null; _prodCerrado = false; _ajTipo = null; _exp = null; _expFu = null; updateWikiView(); return; }
        const v = ev.target.closest('[data-wiki-var]');
        if (v) { _var = v.dataset.wikiVar; _cand = null; _prod = null; _prodCerrado = false; _ajTipo = null; _exp = null; _expFu = null; updateWikiView(); return; }
        // referencias en el texto: llevan a su entrada de «Referencias» y la resaltan
        const ra = ev.target.closest('a.wk-ref-a');
        if (ra) {
            ev.preventDefault();
            const li = _el.querySelector(ra.getAttribute('href'));
            if (li) { li.scrollIntoView({ behavior: 'smooth', block: 'center' }); li.classList.add('on'); setTimeout(() => li.classList.remove('on'), 1800); }
            return;
        }
        const xp = ev.target.closest('[data-wiki-exp]');
        if (xp) { _exp = xp.dataset.wikiExp; _expFu = null; _pintarExplorador(); return; }
        const m = ev.target.closest('[data-wiki-medida]');
        if (m) { _medida = m.dataset.wikiMedida; updateWikiView(); return; }
        const e = ev.target.closest('[data-wiki-ej]');
        if (e) { _abrirEjemplo(JSON.parse(e.dataset.wikiEj)); return; }
        const c = ev.target.closest('[data-wiki-cand]');
        if (c) { _cand = c.dataset.wikiCand === _cand ? null : c.dataset.wikiCand; _pintarCandidata(); return; }
        const pr = ev.target.closest('[data-wiki-prod]');
        if (pr) { const cierra = pr.dataset.wikiProd === _prod; _prod = cierra ? null : pr.dataset.wikiProd; _prodCerrado = cierra; _serieOn = null; _pintarProducto(); return; }
        const at = ev.target.closest('[data-wiki-aj]');
        if (at) { _ajTipo = at.dataset.wikiAj === _ajTipo ? null : at.dataset.wikiAj; _ajTodos = false; _pintarAjustes(); return; }
        if (ev.target.closest('[data-wiki-aj-todos]')) { _ajTodos = true; _pintarAjustes(); return; }
        const cd = ev.target.closest('[data-wiki-cobdom]');
        if (cd) { _cobDom = cd.dataset.wikiCobdom; _pintarFiabilidad(); return; }
        const f = ev.target.closest('[data-wiki-fig]');
        if (f) _abrirFigura(f.dataset.wikiFig, f.dataset.wikiPie);
    });
}

export function setWikiCountry(iso) { if (iso) _iso = iso; }

export async function updateWikiView() {
    if (!_el) return;
    _indice = _indice || await _json('index.json');
    const paises = _indice?.paises || [];
    if (!paises.length) {
        _el.innerHTML = `<div class="wk-vacio">${tx('Las fichas de metodología por país todavía no están publicadas.')}</div>`;
        return;
    }
    if (!_iso || !paises.some(p => p.iso3 === _iso)) _iso = paises.find(p => p.iso3 === 'ARG')?.iso3 || paises[0].iso3;
    const doc = await _json(`${_iso}.json`);
    if (!doc) { _el.innerHTML = `<div class="wk-vacio">${tx('Sin ficha para este país.')}</div>`; return; }
    if (!doc.variables[_var]) _var = Object.keys(doc.variables)[0];
    const v = doc.variables[_var];

    _doc = doc;
    _cob = _indice?.cobertura ? await _json(_indice.cobertura) : null;
    const limit = L(doc, 'limitaciones') || [];
    const ej = _ejemplosPdf(v);
    // Juan (3-dic-2026): «arriba nombre de país pero antes el resto de países para poder elegir o cambiar fácilmente y
    // luego variables visibles y en cada una se pasa a fuentes, deduplicación, relleno»; sin recuadros ni texto largo.
    _el.innerHTML = `
      <div class="wk">
        <header class="wk-cab">
          <nav class="wk-paises wk-paises--top" aria-label="${tx('País')}">${paises.map(p => `<button type="button" class="wk-chip${p.iso3 === _iso ? ' on' : ''}" data-wiki-pais="${p.iso3}">${esc(nombrePais(p.iso3))}</button>`).join('')}</nav>
          <p class="v5-k">${tx('Metodología · país a país')}</p>
          <h1 class="wk-pais">${esc(nombrePais(_iso))}</h1>
          ${doc.prototipo ? `<p class="wk-proto"><b>${tx('Prototipo')}</b> ${esc(L(doc, 'aviso'))}</p>` : ''}
          <nav class="wk-vars" aria-label="${tx('Variable')}">${_gruposVars(doc)}</nav>
        </header>
        <nav class="wk-indice" aria-label="${tx('Secciones')}">
          <a href="#wk-s1"><i>1</i>${tx('Fuentes')}</a><a href="#wk-s2"><i>2</i>${tx('Deduplicación y relleno')}</a>${ej.length ? `<a href="#wk-s3"><i>3</i>${tx('De dónde sale cada dato')}</a>` : ''}${_cob ? `<a href="#wk-s4"><i>4</i>${tx('Fiabilidad')}</a>` : ''}<a href="#wk-s5"><i>5</i>${tx('Correcciones clave')}</a><a href="#wk-ref"><i>§</i>${tx('Referencias')}</a>
        </nav>
        ${_seccionFuentes(v)}
        ${_seccionDedupRelleno(v, doc)}
        ${_seccionEjemplos(ej)}
        ${_cob ? `<section class="wk-sec" id="wk-s4"></section>` : ''}
        ${_seccionCorrecciones(doc, limit)}
        ${_bibliografia(doc)}
        <p class="wk-pie">${tx('Datos: fichas por país de la base agraria de América Latina, versión {v}{p}. Construido el {c}. El visor no calcula ni estima nada: copia las tablas y el texto de la base.',
            { v: esc(doc.version_datos || ''), p: doc.prototipo ? tx(' (tablas de prueba, sin publicar)') : '', c: esc(doc.construido || '') })}</p>
      </div>`;
    _pintarFiabilidad();
    _pintarCronograma(v);
    _enlazarTooltips(v);
    _pintarCandidata();
    _pintarExplorador();
    _pintarAjustes();
    _el.querySelectorAll('.wk-indice a').forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        _el.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    _el.querySelector('.wk')?.classList.add('v5-enter');
}

// ── 0 · Cobertura y fiabilidad (Juan, 3-dic-2026: «para que sepan qué es fiable y qué no y que seguimos metiendo
// datos»). Tablas de la base (cobertura_fiabilidad, cobertura_fiable_desde, cobertura_textos, tipos_estimacion): el
// visor no calcula ni clasifica nada, pinta la clase y los porcentajes que trae cada casilla.
const FIAB = {
    alta: { c: '#5f6e40', es: 'Alta' }, media: { c: '#d39a2c', es: 'Media' },
    baja: { c: '#c0552e', es: 'Baja' }, sin_dato: { c: '#e6ded0', es: 'Sin dato' },
};
const PARTES = [   // [índice en la casilla, color, rótulo]
    [0, '#5f6e40', 'Observado'], [1, '#d39a2c', 'Estimado con observaciones cercanas'], [2, '#e0a184', 'Estimado con un indicador o modelo'],
];
const COB_DOM = { cultivos: 'Cultivos', ganado: 'Ganado', directo: 'Comercio directo', bilateral: 'Comercio bilateral', subnacional: 'Cultivos por regiones' };
const COB_TEXTO = k => { const t = _cob?.textos?.[k]; return t ? (EN && t.en ? t.en : t.es) : ''; };

function _domDeVar(v) {
    if (String(v).startsWith('ganado')) return 'ganado';
    if (v === 'comercio_directo') return 'directo';
    return 'cultivos';
}

function _nombreTer(ter, fila) {
    if (COUNTRIES[ter]) return nombrePais(ter);
    if (ter === 'LAC') return tx('América Latina');
    return EN ? (fila?.en || ter) : ter;
}

function _fuentePpal(id) {
    if (!id) return '';
    if (id === 'estimated') return tx('estimada');
    return etq(id) || id;
}

function _celdaTitulo(ter, fila, d, c) {
    if (!c) return `${_nombreTer(ter, fila)} · ${d[0]}–${d[1]}: ${tx('sin dato')}`;
    const [o, ce, pr, f, n, fu] = c;
    return [`${_nombreTer(ter, fila)} · ${d[0]}–${d[1]}: ${tx(FIAB[f]?.es || f)}`,
        `${tx('Observado')} ${pctTxt(o ?? 0)} · ${tx('cercano')} ${pctTxt(ce ?? 0)} · ${tx('indicador o modelo')} ${pctTxt(pr ?? 0)}`,
        n != null ? tx('{n} casillas con dato', { n: num(n) }) : '',
        fu ? `${tx('Fuente principal')}: ${_fuentePpal(fu)}` : ''].filter(Boolean).join('\n');
}

function _pintarFiabilidad() {
    const host = _el?.querySelector('#wk-s4');
    if (!host || !_cob) return;
    const doms = _cob.dominios || [];
    if (!_cobDom || !doms.includes(_cobDom)) _cobDom = doms.includes(_domDeVar(_var)) ? _domDeVar(_var) : doms[0];
    const filas = _cob.filas?.[_cobDom] || {};
    const dec = _cob.decadas || [];
    const paises = Object.keys(filas).filter(k => COUNTRIES[k]).sort((a, b) => nombrePais(a).localeCompare(nombrePais(b), LOCALE));
    const regiones = Object.keys(filas).filter(k => !COUNTRIES[k] && k !== 'LAC').sort((a, b) => a.localeCompare(b, LOCALE));
    const orden = [...(filas.LAC ? ['LAC'] : []), ...regiones, ...paises];
    const aqui = filas[_iso];
    const desde = _cob.desde?.[_cobDom]?.[_iso];
    const lineaTer = ter => {
        const fila = filas[ter];
        const celdas = dec.map((d, i) => {
            const c = fila.d[i];
            const f = c ? c[3] : 'sin_dato';
            return `<span class="wk-hm__c" style="background:${FIAB[f]?.c || FIAB.sin_dato.c}" title="${esc(_celdaTitulo(ter, fila, d, c))}"></span>`;
        }).join('');
        const btn = COUNTRIES[ter] ? `data-wiki-pais="${ter}"` : '';
        return `<div class="wk-hm__f${ter === _iso ? ' on' : ''}${COUNTRIES[ter] ? '' : ' agr'}"><${COUNTRIES[ter] ? 'button type="button"' : 'span'} class="wk-hm__n" ${btn}>${esc(_nombreTer(ter, fila))}</${COUNTRIES[ter] ? 'button' : 'span'}>${celdas}</div>`;
    };
    const ejes = dec.map((d, i) => `<span class="wk-hm__a">${i % 2 === 0 ? d[0] : ''}</span>`).join('');
    const barras = aqui ? dec.map((d, i) => {
        const c = aqui.d[i];
        const partes = c ? PARTES.map(([k, col]) => `<i style="height:${Math.max(0, c[k] ?? 0)}%;background:${col}"></i>`).join('') : '';
        return `<div class="wk-ap__b" title="${esc(_celdaTitulo(_iso, aqui, d, c))}"><div class="wk-ap__col">${partes}</div><span>${i % 2 === 0 ? d[0] : ''}</span></div>`;
    }).join('') : '';
    const periodos = aqui?.p?.length ? `<table class="wk-tab wk-cob-per"><thead><tr><th>${tx('Periodo')}</th><th>${tx('Fiabilidad')}</th><th>${tx('Observado')}</th><th>${tx('Cercano')}</th><th>${tx('Indicador o modelo')}</th><th>${tx('Fuente principal')}</th></tr></thead><tbody>${aqui.p.map(([a, b, o, ce, pr, f, , fu]) =>
        `<tr><td>${a}–${b}</td><td><i class="wk-cob-sw" style="background:${FIAB[f]?.c}"></i>${tx(FIAB[f]?.es || f || '')}</td><td>${pctTxt(o ?? 0)}</td><td>${pctTxt(ce ?? 0)}</td><td>${pctTxt(pr ?? 0)}</td><td>${esc(_fuentePpal(fu))}</td></tr>`).join('')}</tbody></table>` : '';
    const reglas = ['alta', 'media', 'baja', 'sin_dato'].map(k => `<li><i class="wk-cob-sw" style="background:${FIAB[k].c}"></i>${esc(COB_TEXTO('regla:' + k))}</li>`).join('');
    const listaDesde = doms.map(d => {
        const x = _cob.desde?.[d]?.[_iso];
        return x ? `<li><b>${tx(COB_DOM[d])}</b> ${x.anio ? tx('desde {a}', { a: x.anio }) : tx('todavía no')}</li>` : '';
    }).join('');
    host.innerHTML = `<h2 class="wk-h"><i class="wk-h__n">4</i>${tx('Cobertura y fiabilidad')}</h2>
      <p class="wk-texto">${esc(COB_TEXTO('general'))}</p>
      <ul class="wk-cob-reglas">${reglas}</ul>
      <div class="wk-sel"><span class="wk-sel__k">${tx('Datos')}</span><nav class="wk-vars">${doms.map(d => `<button type="button" class="wk-chip${d === _cobDom ? ' on' : ''}" data-wiki-cobdom="${d}">${tx(COB_DOM[d] || d)}</button>`).join('')}</nav></div>
      <p class="wk-nota">${esc(COB_TEXTO('dominio:' + _cobDom))}</p>
      ${aqui ? `<h3 class="wk-h3">${tx('{p}: de dónde sale cada década', { p: esc(nombrePais(_iso)) })}</h3>
      ${desde?.es ? `<p class="wk-cob-desde">${esc(EN && desde.en ? desde.en : desde.es)}</p>` : ''}
      <div class="wk-ap" role="img" aria-label="${tx('Parte observada y estimada del volumen por década')}">${barras}</div>
      <p class="wk-leyenda">${PARTES.map(([, col, r]) => `<span><i class="wk-cob-sw" style="background:${col}"></i>${tx(r)}</span>`).join('')}</p>
      ${periodos}` : ''}
      <h3 class="wk-h3">${tx('Todos los países, década a década')}</h3>
      <p class="wk-nota">${tx('Cada casilla es una década; el color, su fiabilidad según la regla de arriba. Pasa el puntero para ver los porcentajes y la fuente principal; pulsa un país para abrir su ficha.')}</p>
      <div class="wk-hm" style="--n:${dec.length}">${orden.map(lineaTer).join('')}<div class="wk-hm__f wk-hm__eje"><span class="wk-hm__n"></span>${ejes}</div></div>
      ${listaDesde ? `<h3 class="wk-h3">${tx('Fiable desde (al menos el 70 % del volumen observado)')}</h3><ul class="wk-cob-lista">${listaDesde}</ul>` : ''}
      ${_tiposEstimacion()}`;
}

/* Tipos de estimación con un ejemplo real de la base cada uno (tabla tipos_estimacion de la capataz). Las cifras de
   las vecinas salen de los campos de la tabla; en la copia pública, las de fuentes b y c llegan vacías (publicar.py)
   y se dice solo la referencia. */
function _tiposEstimacion() {
    const tipos = (_cob?.tipos || []).filter(t => t.m !== 'observed' && t.m !== 'missing');
    if (!tipos.length) return '';
    const grupos = [['cercano', 'Con observaciones cercanas'], ['proxy', 'Con un indicador o un modelo'], ['sin_dato', 'Sin dato']];
    const ej = e => {
        const vec = (e.vecinas || []).map(x => `${esc(x.year)}: ${x.valor != null ? `${esc(num(Number(x.valor)))} ${esc(e.unidad || '')}` : tx('cifra de una fuente con derechos restringidos')}${x.source_id ? ` (${esc(etq(x.source_id))}${x.pagina ? `, p. ${esc(x.pagina)}` : ''})` : ''}`).join(' · ');
        return `<li>${esc(nombrePais(e.iso3))} · ${esc(shortItemLabel(e.item || ''))} · ${esc(e.year)}: <b>${esc(num(Math.round(Number(e.valor))))} ${esc(e.unidad || '')}</b>${vec ? `<br><span class="wk-cob-vec">${tx('Vecinas')}: ${vec}</span>` : ''}</li>`;
    };
    return `<h3 class="wk-h3">${tx('Cómo se estima, con un ejemplo real')}</h3>
      ${grupos.map(([g, r]) => {
        const ts = tipos.filter(t => t.tipo === g);
        return ts.length ? `<h4 class="wk-h4">${tx(r)}</h4><dl class="wk-cob-tipos">${ts.map(t => `<dt>${esc(EN && t.en ? t.en : t.e)}</dt><dd>${esc(EN && t.xn ? t.xn : t.x)}${t.ejemplos?.length ? `<ul class="wk-cob-ej">${t.ejemplos.slice(0, 2).map(ej).join('')}</ul>` : ''}</dd>`).join('')}</dl>` : '';
      }).join('')}`;
}

// «The making of» (firma de Juan LAT-VISOR-IMAGENES-0112 D): las cuatro únicas páginas de fuente del visor público,
// con cita completa y derechos, y una cifra de la base que sale de esa página. Igual para todos los países.
function _seccionMakingOf(mo) {
    const ej = mo?.ejemplos || [];
    if (!ej.length) return '';
    const citaMO = x => L2(x, 'cita_publica') || _citaLimpia(x.cita);
    const derMO = x => L2(x, 'derechos_publico') || _derechosLimpios(x.derechos);
    return `<section class="wk-sec wk-mo" id="wk-mo"><h2 class="wk-h"><i class="wk-h__n">★</i>The making of</h2>
      <p class="wk-lede">${tx('Cuatro páginas de las fuentes impresas de la base y una cifra que sale de cada una: así se pasa del papel a la serie.')}</p>
      <div class="wk-mo__g">${ej.map((x, i) => `
        <article class="wk-mo__c" style="--i:${i}">
          ${x.imagen ? `<button type="button" class="wk-fig__btn" data-wiki-fig="${esc(x.imagen)}" data-wiki-pie="${esc([citaMO(x), derMO(x)].filter(Boolean).join(' · '))}"><img src="${esc(x.imagen)}" alt="${esc(x.titulo)}" loading="lazy"></button>`
              : `<div class="wk-mo__ph"><span>${tx('Página pendiente de la base')}</span></div>`}
          <div class="wk-mo__t">
            <p class="v5-k">${esc(x.id)}</p>
            <p class="wk-mo__h">${esc(L2(x, 'titulo_publico') || publico(x.titulo))}</p>
            ${x.casilla_valor ? `<p class="wk-mo__k">${tx('Esta cifra de la base sale de aquí')}</p><p class="wk-mo__v">${esc(isFinite(+x.casilla_valor) ? Math.round(+x.casilla_valor).toLocaleString(LOCALE) : x.casilla_valor)} <small>${esc(unid(x.casilla_unidad || ''))}</small></p><p class="wk-mo__p">${esc([prodMO(x.producto), x.anio].filter(Boolean).join(' · '))}</p>` : ''}
            ${x.cuadro || x.pagina_impresa || x.pdf_pagina ? `<p class="wk-mo__p">${esc([x.cuadro, x.pagina_impresa ? tx('p. impresa {n}', { n: x.pagina_impresa }) : '', x.pdf_pagina ? tx('p. {n} del PDF', { n: x.pdf_pagina }) : ''].filter(Boolean).join(' · '))}</p>` : ''}
            ${L2(x, 'nota_publica') ? `<p class="wk-mo__p">${esc(L2(x, 'nota_publica'))}</p>` : ''}
            ${x.cita_publica || x.cita ? `<p class="wk-mo__cita">${esc(citaMO(x))}</p>` : ''}
            ${x.derechos_publico || x.derechos ? `<p class="wk-mo__der">${esc(derMO(x))}</p>` : ''}
            ${x.con_datos && !x.casilla_valor ? `<p class="wk-mo__nota">${tx('Página extraída; esta tabla aún no entra en la base.')}</p>` : ''}
            ${!x.imagen && !x.cita ? PEND(tx('cita, derechos, página y la cifra que sale de ella (making_of.csv).')) : ''}
          </div>
        </article>`).join('')}</div>
    </section>`;
}

// mientras la base no mande cita y derechos públicos: fuera «edición en x.pdf», «PDF p.», «Copia en 02 (…)» y notas
function _citaLimpia(c) {
    return publico(String(c || '').replace(/;\s*edici[oó]n en [^;]*?\.pdf/gi, '').replace(/;\s*PDF p\.\s*\d+/gi, '')
        .replace(/\.?\s*Copia en 02[^.]*\.?/gi, '.'));
}
function _derechosLimpios(d) {
    return publico(String(d || '').split('|')[0].replace(/\s*;?\s*Hechos y citas de la ficha.*$/i, ''));
}

// Referencia total de fuentes de la ficha (Juan): fuentes_por_ficha.csv de la base; y, de la ficha 1.10.2, las
// fuentes revisadas antes de 1961 (las que entran y las que se apartan).
function _totalFuentes(doc) {
    const c = doc.candidatas || [];
    if (!c.length && !doc.n_fuentes_total) return '';
    const entran = c.filter(x => x.entra).length;
    return `<div class="wk-total">
        ${doc.n_fuentes_total ? `<div><span class="wk-total__n">${doc.n_fuentes_total}</span><span class="wk-total__t">${tx('fuentes en esta ficha')}${doc.n_fuentes_sin_faostat != null ? `<br>${tx('<b>{n}</b> sin contar FAOSTAT', { n: doc.n_fuentes_sin_faostat })}` : ''}</span></div>` : ''}
        ${c.length ? `<div><span class="wk-total__n wk-total__n--2">${c.length}</span><span class="wk-total__t">${tx('revisadas antes de 1961')}<br>${tx('<b>{a}</b> entran · <b>{b}</b> se apartan', { a: entran, b: c.length - entran })}</span></div>` : ''}
      </div>`;
}

// Juan: «el 97 % de fuente depende del año»: la parte de fuente, tramo a tramo (relleno.csv de la base: observado y
// observado convertido sobre el total del tramo, por volumen si lo hay y si no por casillas)
function _fuentePorTramo(v) {
    const rel = v.relleno || [];
    const orden = { 'antes de 1900': 0, '1900-1960': 1, '1961-2023': 2 };
    const campo = rel.some(r => r.volumen > 0) ? 'volumen' : 'casillas';
    return [...new Set(rel.map(r => r.tramo))].sort((a, b) => (orden[a] ?? 9) - (orden[b] ?? 9)).map(tr => {
        // las casillas «sin dato» (comercio antes de la primera fuente) no son cifras: no cuentan en el total
        const rs = rel.filter(r => r.tramo === tr && r.clase !== 'sin_dato');
        const tot = rs.reduce((s, r) => s + r[campo], 0);
        const obs = rs.filter(r => r.clase === 'observado' || r.clase === 'observado_convertido').reduce((s, r) => s + r[campo], 0);
        return { tr, pct: tot ? (obs / tot) * 100 : null, campo };
    }).filter(x => x.pct != null);
}

function _kpis(v) {
    const tramos = _fuentePorTramo(v);
    const ks = [
        tramos.length
            ? [tx('De fuente, según la época'), `<span class="wk-kpi__tr">${tramos.map(x => `<span><b>${pctTxt(x.pct, 0)}</b><small>${esc(tramoTxt(x.tr))}</small></span>`).join('')}</span>`,
                tramos[0].campo === 'volumen' ? tx('parte del volumen que sale de cifras de fuente; el resto, estimado') : tx('parte de las casillas que sale de cifras de fuente; el resto, estimado')]
            : [tx('Volumen de fuente'), pctTxt(v.volumen_de_fuente ?? 0), tx('del volumen sale de cifras observadas')],
        [tx('Casillas'), fmt(v.casillas), tx('{n} observadas', { n: fmt(v.observadas) })],
        [tx('Fuentes'), String(v.n_fuentes ?? (v.fuentes || []).length), tx('con alguna casilla observada')],
        [tx('Unidad'), esc(unid(v.unidad)), esc(L(v, 'etiqueta'))],
    ];
    return `<section class="wk-kpis">${ks.map(([k, n, s], i) => `<div class="wk-kpi" style="--i:${i}"><span class="wk-kpi__k">${k}</span><span class="wk-kpi__n${String(n).length > 7 && !String(n).includes('wk-kpi__tr') ? ' wk-kpi__n--s' : ''}">${n}</span><span class="wk-kpi__s">${s}</span></div>`).join('')}</section>`;
}

// 1 · Fuentes: relato corto de cómo se reconstruye la serie (Juan, 3-dic-2026: «mejor narrativa de fuentes usadas: en
// México la producción se reconstruye de x y x fuente, como en emisiones hacemos… en CHE»), con cada fuente enlazada
// a su referencia, y el gráfico gris (años con cifra) y color (años elegida). Todo sale de fuentes_por_pais y relleno
// de la base: el visor solo ordena y cuenta años.
const FRASE_VAR = {
    cultivos_produccion: () => tx('la producción de cultivos'), cultivos_superficie: () => tx('la superficie cosechada'),
    cultivos_rendimiento: () => tx('el rendimiento de los cultivos'), ganado_cabezas: () => tx('las cabezas de ganado'),
    ganado_produccion: () => tx('la producción animal'), usos_suelo: () => tx('los usos del suelo'), comercio_directo: () => tx('el comercio directo'),
};
const refId = id => 'ref-' + String(idsDe(id)[0] || id).replace(/[^\w-]/g, '_');
const refA = id => `<a class="wk-ref-a" href="#${refId(id)}">${esc(etq(id))}</a>`;
const yY = xs => xs.length <= 1 ? (xs[0] || '') : `${xs.slice(0, -1).join(', ')}${tx(' y ')}${xs[xs.length - 1]}`;
const TRAMO_FRASE = { 'antes de 1900': () => tx('antes de 1900'), '1900-1960': () => tx('entre 1900 y 1960'), '1961-2023': () => tx('desde 1961') };

function _narrativa(v) {
    const f = _fuentesUnidas(v);
    if (!f.length) return '';
    const conUsada = f.some(r => r.anios_usada);
    const anios = (r, cond) => {
        const tr = conUsada ? _tramos(r.anios_usada) : (r.desde != null ? [[r.desde, r.hasta]] : []);
        const out = [];
        tr.forEach(([a, b]) => { for (let y = a; y <= b; y++) if (cond(y)) out.push(y); });
        return out;
    };
    const grupo = cond => f.map(r => ({ r, ys: anios(r, cond) })).filter(x => x.ys.length).sort((a, b) => b.ys.length - a.ys.length);
    const antes = grupo(y => y < 1961), despues = grupo(y => y >= 1961);
    const rango = ys => { const a = Math.min(...ys), b = Math.max(...ys); return a === b ? `${a}` : `${a}–${b}`; };
    const lista = xs => yY(xs.map(x => `${refA(x.r.id)} <span class="wk-narr-a">(${rango(x.ys)})</span>`));
    const frases = [tx('En {p}, {v} se reconstruye con {n} fuentes.', { p: esc(nombrePais(_iso)), v: (FRASE_VAR[_var] || (() => esc(L(v, 'etiqueta'))))(), n: f.length })];
    if (antes.length) frases.push(tx('Antes de 1961 la cifra sale sobre todo de {l}', { l: lista(antes.slice(0, 3)) })
        + (antes.length > 3 ? tx(', y de otras {n}', { n: antes.length - 3 }) : '') + '.');
    if (despues.length) frases.push(tx('Desde 1961, de {l}.', { l: lista(despues.slice(0, 2)) }));
    const tramos = _fuentePorTramo(v);
    if (tramos.length) frases.push(tx('Sale de cifras de fuente {x}; el resto se estima (apartado 2).', {
        x: yY(tramos.map(t => tx('el {p} {t}', { p: `<b>${pctTxt(t.pct, 0)}</b>`, t: (TRAMO_FRASE[t.tr] || (() => esc(t.tr)))() }))),
    }) + (tramos[0].campo === 'casillas' ? ' ' + tx('(por casillas)') : ''));
    return `<p class="wk-narr-lede">${frases.join(' ')}</p>`;
}

function _seccionFuentes(v) {
    const f = _fuentesUnidas(v);
    const conN = f.some(x => x.n_productos != null);
    const matriz = f.some(x => x.anios_cifra || x.anios_usada);
    return `<section class="wk-sec" id="wk-s1"><h2 class="wk-h"><i class="wk-h__n">1</i>${tx('Fuentes')}</h2>
      ${_narrativa(v)}
      ${f.length ? `<h3 class="wk-h3">${tx('Qué fuente cubre qué años')}</h3><p class="wk-nota">${matriz ? tx('En gris, los años en que la fuente tiene cifra; en color, los años en que es la elegida. A la derecha, su parte del volumen total y cuántos productos aporta.') : (conN ? tx('La intensidad de cada barra es su parte del volumen total; a la derecha, esa parte y cuántos productos aporta.') : tx('La intensidad de cada barra es su parte del volumen total; a la derecha, esa parte.'))}</p><div class="wk-crono" id="wk-crono"></div>` : ''}
    </section>`;
}

// Filas de «Qué fuente cubre qué años»: las de una misma obra («X;X» y «X») se juntan en una (solo sumas: casillas y
// parte del volumen; productos, el mayor de las filas, porque los de «X;X» son de los de «X»). Años con cifra y años
// elegidos (anios_cifra / anios_usada, tramos «1890-1912;1915»), si la base los trae: se unen.
function _fuentesUnidas(v) {
    const m = new Map();
    for (const r of (v.fuentes || [])) {
        const k = idsDe(r.id).join(';');
        const a = m.get(k);
        if (!a) { m.set(k, { ...r, id: k }); continue; }
        if ((r.cuota || 0) > (a._cuotaMax ?? a.cuota ?? 0)) { a.cita = r.cita || a.cita; a._cuotaMax = r.cuota; }
        a.desde = Math.min(a.desde, r.desde); a.hasta = Math.max(a.hasta, r.hasta);
        a.casillas = (a.casillas || 0) + (r.casillas || 0);
        a.cuota = (a.cuota || 0) + (r.cuota || 0);
        if (r.n_productos != null) a.n_productos = Math.max(a.n_productos ?? 0, r.n_productos);
        a.nota = a.nota || r.nota;
        for (const c of ['anios_cifra', 'anios_usada']) if (r[c]) a[c] = [a[c], r[c]].filter(Boolean).join(';');
    }
    return [...m.values()];
}
// «1890-1912;1915» -> [[1890, 1912], [1915, 1915]], unidos y en orden
function _tramos(s) {
    const ys = new Set();
    String(s || '').split(';').forEach(t => {
        const m = t.trim().match(/^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/);
        if (m) for (let y = +m[1]; y <= +(m[2] || m[1]); y++) ys.add(y);
    });
    const out = [];
    [...ys].sort((a, b) => a - b).forEach(y => { const u = out[out.length - 1]; if (u && u[1] === y - 1) u[1] = y; else out.push([y, y]); });
    return out;
}
const GRIS_CIFRA = '#c9c3b6';
const pctC = x => (x > 0 && x < 0.05) ? `<${(0.1).toLocaleString(LOCALE)}${PC}` : pctTxt(x || 0);   // una parte pequeña no es «0 %»

function _pintarCronograma(v) {
    const host = _el.querySelector('#wk-crono');
    if (!host || typeof d3 === 'undefined') return;
    const f = _fuentesUnidas(v);
    const conN = f.some(x => x.n_productos != null);
    // Con años con cifra y elegidos (como el visor de CHE): gris = la fuente tiene cifra; color = es la elegida
    const matriz = f.some(x => x.anios_cifra || x.anios_usada);
    const W = host.clientWidth || 800, fila = 36, izq = Math.min(340, W * 0.36), der = conN ? 150 : 70;
    const H = f.length * fila + 34;
    const y0 = Math.min(...f.map(x => x.desde)), y1 = Math.max(...f.map(x => x.hasta));
    const x = d3.scaleLinear().domain([y0, y1 + 1]).range([izq, W - der]);
    const maxC = Math.max(...f.map(x => x.cuota), 1);
    const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('class', 'wk-crono-svg');
    const ax = svg.append('g').attr('transform', `translate(0,${H - 22})`)
        .call(d3.axisBottom(x).ticks(Math.min(10, Math.floor((W - izq) / 70))).tickFormat(d3.format('d')).tickSize(0));
    ax.select('.domain').remove();
    ax.selectAll('text').attr('class', 'wk-ax');
    svg.append('g').selectAll('line').data(x.ticks(10)).join('line')
        .attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', 0).attr('y2', H - 26).attr('class', 'wk-grid');
    const g = svg.selectAll('g.wk-fila').data(f).join('g').attr('class', 'wk-fila').attr('transform', (d, i) => `translate(0,${i * fila + 4})`);
    g.append('text').attr('x', izq - 12).attr('y', fila / 2).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'wk-fuente')
        .text(d => { const s = String(etq(d.id) || d.cita || d.id); return s.length > 48 ? s.slice(0, 47) + '…' : s; });
    g.append('rect').attr('x', izq).attr('width', W - der - izq).attr('y', 6).attr('height', fila - 12).attr('rx', 0).attr('class', 'wk-carril');
    const color = (d, i) => CAT_COLORS[i % CAT_COLORS.length];
    if (matriz) {
        g.each(function (d, i) {
            const gi = d3.select(this);
            const usada = _tramos(d.anios_usada);
            gi.selectAll('rect.wk-cifra').data(_tramos(d.anios_cifra)).join('rect').attr('class', 'wk-tramo wk-cifra')
                .attr('x', t => x(t[0])).attr('width', t => Math.max(2, x(t[1] + 1) - x(t[0])))
                .attr('y', 9).attr('height', fila - 18).attr('fill', GRIS_CIFRA);
            gi.selectAll('rect.wk-usada').data(usada).join('rect').attr('class', 'wk-tramo wk-usada')
                .attr('x', t => x(t[0])).attr('width', t => Math.max(2, x(t[1] + 1) - x(t[0])))
                .attr('y', 9).attr('height', fila - 18).attr('fill', color(d, i))
                .style('animation-delay', `${i * 60}ms`);
        });
    } else {
        g.append('rect').attr('class', 'wk-tramo')
            .attr('x', d => x(d.desde)).attr('width', d => Math.max(4, x(d.hasta + 1) - x(d.desde)))
            .attr('y', 9).attr('height', fila - 18).attr('rx', 0)
            .attr('fill', color)
            .attr('fill-opacity', d => 0.35 + 0.65 * Math.sqrt(d.cuota / maxC))
            .style('animation-delay', (d, i) => `${i * 60}ms`);
    }
    g.append('text').attr('x', W - der + 10).attr('y', fila / 2).attr('dy', '.35em').attr('class', 'wk-n')
        .text(d => (matriz && !d.anios_usada ? tx('no se elige') : pctC(d.cuota)) + (d.n_productos != null ? tx(' · {n} prod.', { n: d.n_productos }) : ''));
    const anios = s => _tramos(s).map(t => t[0] === t[1] ? t[0] : `${t[0]}–${t[1]}`).join(', ');
    g.on('mousemove', (ev, d) => showTooltip(ev, { title: esc(d.cita || etq(d.id)), value: `<b>${d.desde}–${d.hasta}</b>`,
        sub: `${tx('{n} casillas observadas · {p} del volumen total', { n: fmt(d.casillas || 0), p: pctC(d.cuota) })}${d.n_productos != null ? tx(' · {n} productos', { n: d.n_productos }) : ''}`
            + (matriz ? `<br>${tx('Elegida')}: ${esc(anios(d.anios_usada) || tx('ningún año'))}<br>${tx('Con cifra')}: ${esc(anios(d.anios_cifra) || '—')}` : '')
            + `${d.nota ? '<br>' + esc(d.nota) : ''}` }))
        .on('mouseleave', hideTooltip);
}

function _seccionCobertura(v) {
    const filas = v.cobertura.map(c => {
        const usado = c.top.reduce((s, p) => s + p.cuota, 0);
        const otros = Math.max(0, 1 - usado);
        const trT = tramoTxt(c.tramo);
        const seg = c.top.map((p, i) => `<span class="wk-seg" style="flex:${p.cuota};background:${CAT_COLORS[i % CAT_COLORS.length]}" data-tt="${esc(JSON.stringify({ t: shortItemLabel(p.producto), c: p.cuota, tr: trT }))}">${p.cuota > 0.07 ? esc(shortItemLabel(p.producto)) : ''}</span>`).join('');
        const vars = { n: c.n_80, b: c.n_90, c: c.n_95, d: c.productos };
        return `<div class="wk-cob">
          <div class="wk-cob__t"><b>${esc(trT)}</b><span>${c.n_80 === 1 ? tx('{n} producto hace el 80 % · {b} el 90 % · {c} el 95 % <i>(de {d})</i>', vars) : tx('{n} productos hacen el 80 % · {b} el 90 % · {c} el 95 % <i>(de {d})</i>', vars)}</span></div>
          <div class="wk-barra">${seg}${otros > 0.004 ? `<span class="wk-seg wk-seg--otros" style="flex:${otros}" data-tt="${esc(JSON.stringify({ t: tx('Resto'), c: otros, tr: trT }))}"></span>` : ''}</div>
        </div>`;
    }).join('');
    const lede = L(v, 'lede_cobertura');
    return `<section class="wk-sec" id="wk-s4"><h2 class="wk-h"><i class="wk-h__n">4</i>${tx('Cuánto pesa cada producto')}</h2>
      ${lede ? `<p class="wk-lede">${esc(lede)}</p>` : ''}${filas}</section>`;
}

// clases de la base para cada casilla (capataz, 1.11): observado, observado convertido, estimado
const CLASES = [
    ['observado', tx('Observado'), '#7d8a5c', tx('La cifra está impresa en la fuente y se copia tal cual.')],
    ['observado_convertido', tx('Observado convertido'), '#4f7f8c', tx('La cifra está en la fuente, pero se pasa a otra unidad, campaña o año.')],
    ['estimado', tx('Estimado'), '#c0552e', tx('No hay cifra en la fuente: la base la estima con el método que se dice abajo.')],
    ['sin_dato', tx('Sin dato'), '#cfc4b2', tx('No hay fuente ni estimación: la casilla queda vacía, no es un cero (comercio antes del primer año con fuente de cada país y flujo).')],
];

// 2b · Cómo se rellenan los huecos: clase de cada casilla y método de cada estimado (explicaciones plegadas)
function _parteRelleno(v, doc) {
    const rel = v.relleno || [];
    const hayVol = rel.some(r => r.volumen > 0);
    const campo = _medida === 'volumen' && hayVol ? 'volumen' : 'casillas';
    const orden = { 'antes de 1900': 0, '1900-1960': 1, '1961-2023': 2 };
    const tramos = [...new Set(rel.map(r => r.tramo))].sort((a, b) => (orden[a] ?? 9) - (orden[b] ?? 9));
    const conClase = rel.some(r => r.clase);
    const medida = n => campo === 'volumen' ? `${fmt(n)} ${esc(unid(v.unidad))}` : tx('{n} casillas', { n: fmt(n) });
    const conm = hayVol ? `<div class="wk-conm" role="group" aria-label="${tx('Medir por')}"><button type="button" class="${campo === 'volumen' ? 'on' : ''}" data-wiki-medida="volumen">${tx('Por volumen')}</button><button type="button" class="${campo === 'casillas' ? 'on' : ''}" data-wiki-medida="casillas">${tx('Por casillas')}</button></div>` : '';

    // a) tres clases
    let clases = '';
    if (conClase) {
        const filas = tramos.map(t => {
            const rs = rel.filter(r => r.tramo === t);
            const tot = rs.reduce((s, r) => s + r[campo], 0);
            if (!tot) return '';
            const trT = tramoTxt(t);
            const seg = CLASES.map(([id, l, c]) => {
                const n = rs.filter(r => r.clase === id).reduce((s, r) => s + r[campo], 0);
                return n ? `<span class="wk-seg" style="flex:${n};background:${c}" data-tt="${esc(JSON.stringify({ t: l, n, tot, tr: trT, campo }))}">${n / tot > 0.1 ? Math.round((n / tot) * 100) + PC : ''}</span>` : '';
            }).join('');
            return `<div class="wk-cob"><div class="wk-cob__t"><b>${esc(trT)}</b><span>${medida(tot)}</span></div><div class="wk-barra wk-barra--alta">${seg}</div></div>`;
        }).join('');
        clases = `<div class="wk-clases">${CLASES.filter(([id]) => id !== 'sin_dato' || rel.some(r => r.clase === id)).map(([id, l, c, d]) => `<div class="wk-clase" style="--c:${c}"><b>${l}</b><span>${d}</span></div>`).join('')}</div>${filas}`;
    } else {
        clases = `<div class="wk-clases">${CLASES.filter(([id]) => id !== 'sin_dato').map(([id, l, c, d]) => `<div class="wk-clase" style="--c:${c}"><b>${l}</b><span>${d}</span></div>`).join('')}</div>
          ${PEND(tx('la clase de cada casilla (observado, observado convertido o estimado) llega con la 1.11 en relleno.csv. Abajo, los métodos tal y como los nombra hoy la base.'))}`;
    }

    // b) método a método: colores sencillos por clase (verdes = observado, azul = convertido, cálidos = estimado,
    // gris = cero) y, debajo, qué es cada caso
    // sin clase en la base: estimado (2) salvo los métodos que la base llama observados
    const esObservado = m => /impreso y trazado|producción y superficie observadas|reparto de un total impreso/.test(m);
    const claseDe = m => Math.min(...rel.filter(r => r.metodo === m).map(r => ORDEN_CLASE[r.clase] ?? (esObservado(m) ? 0 : 2)));
    const metodos = [...new Set(rel.map(r => r.metodo))]
        .sort((a, b) => (claseDe(a) - claseDe(b)) || a.localeCompare(b, EN ? 'en' : 'es'));
    const nomM = m => {   // nombre público solo si es el mismo para todas las filas del método; si no, el general
        const pubs = new Set(rel.filter(r => r.metodo === m).map(r => L2(r, 'metodo_publico')).filter(Boolean));
        // sin nombre público único: el general de la base (metodo_en de relleno.csv en inglés)
        const gen = EN ? (rel.find(r => r.metodo === m && r.metodo_en)?.metodo_en || m) : m;
        return publico(pubs.size === 1 ? [...pubs][0] : gen);
    };
    const PAL = [['#7d8a5c', '#a3b07a', '#5f6b43', '#c2c99f'], ['#4f7f8c', '#8fb3bb'],
        ['#c0552e', '#d39a2c', '#8c3a1d', '#e0b75c', '#d77a5b', '#a86a2a', '#6c3216', '#b98a3e', '#e9a07f']];
    const usados = [0, 0, 0];
    const COL = new Map(metodos.map(m => {
        if (/cero/i.test(m)) return [m, '#cfc4b2'];
        const c = claseDe(m);
        return [m, PAL[c][usados[c]++ % PAL[c].length]];
    }));
    const colorM = m => COL.get(m) || '#a99a86';
    const filasM = tramos.map(t => {
        const rs = rel.filter(r => r.tramo === t);
        const tot = rs.reduce((s, r) => s + r[campo], 0);
        if (!tot) return '';
        const trT = tramoTxt(t);
        const seg = metodos.map(m => {
            const n = rs.filter(r => r.metodo === m).reduce((s, r) => s + r[campo], 0);
            return n ? `<span class="wk-seg" style="flex:${n};background:${colorM(m)}" data-tt="${esc(JSON.stringify({ t: nomM(m), n, tot, tr: trT, campo }))}">${n / tot > 0.12 ? Math.round((n / tot) * 100) + PC : ''}</span>` : '';
        }).join('');
        return `<div class="wk-cob"><div class="wk-cob__t"><b>${esc(trT)}</b><span>${medida(tot)}</span></div><div class="wk-barra">${seg}</div></div>`;
    }).join('');

    // c) qué es cada caso, en prosa (Juan: «más narrativo, no en cajas»; sin «regla A4»)
    const PROXY = { poblacion: tx('la población del país'), comercio_propio: tx('el comercio del propio producto'), analogo_regional: tx('un país vecino parecido (análogo regional)'),
        tendencia_propia: tx('la tendencia de la propia serie'), recta_entre_cifras: tx('una recta entre las dos cifras impresas'), prueba_de_cero: tx('una prueba de que la cifra es cero'),
        derivada_de_otra_cifra: tx('otra cifra de la base'), 'identidad_P=AxY': tx('la identidad producción = superficie × rendimiento'),
        otros_cultivos_o_tierra: tx('otros cultivos o la tierra del país') };
    const proxyTxt = s => PROXY[s] || String(s || '').replace(/_/g, ' ');
    const anclaTxt = r => r.ancla_desde == null ? '' : r.n_anclas > 1
        ? tx(', anclada en {n} cifras impresas entre {a} y {b}', { n: fmt(r.n_anclas), a: r.ancla_desde, b: r.ancla_hasta })
        : tx(', anclada en la cifra impresa de {a}', { a: r.ancla_desde });
    const fichaM = m => {
        const rs = rel.filter(r => r.metodo === m);
        const cas = rs.reduce((s, r) => s + r.casillas, 0);
        const casos = rs.filter(r => r.explicacion || r.proxy);
        const tramosM = [...new Set(rs.map(r => r.tramo))].sort((a, b) => (ORDEN_TRAMO[a] ?? 9) - (ORDEN_TRAMO[b] ?? 9)).map(tramoTxt).join(tx(' y '));
        const n = nomM(m);
        let txt = `<b style="--c:${colorM(m)}">${esc(n.charAt(0).toUpperCase() + n.slice(1))}</b>. ${tx('{n} casillas en {t}', { n: fmt(cas), t: esc(tramosM) })}.`;
        const frase = r => r.explicacion ? publico(L2(r, 'explicacion')).replace(/^con /, EN ? 'with ' : 'Se calcula con ')
            : tx('Se calcula con {p}{a}', { p: proxyTxt(r.proxy), a: anclaTxt(r) });
        // la misma explicación una sola vez, con sus casillas por tramo
        const grupos = d3.rollups(casos, g => g, r => frase(r).replace(/\.$/, ''));
        const cuenta = g => [...g].sort((a, b) => (ORDEN_TRAMO[a.tramo] ?? 9) - (ORDEN_TRAMO[b.tramo] ?? 9)).map(r => tx('{n} en {t}', { n: fmt(r.casillas), t: esc(tramoTxt(r.tramo)) })).join(', ');
        if (grupos.length === 1) txt += ` ${esc(grupos[0][0])}.`;
        else if (grupos.length > 1) txt += '</p><ul class="wk-narr__l">' + grupos.map(([f, g]) => `<li>${esc(f)} <i>${tx('({c} casillas)', { c: cuenta(g) })}</i></li>`).join('') + '</ul><p class="wk-narr__p wk-narr__fin">';
        return `<p class="wk-narr__p">${txt}</p>`;
    };
    const notaConv = /^cultivos/.test(_var) && conClase
        ? `<p class="wk-nota wk-nota--aviso">${tx('<b>Aviso de la base.</b> En cultivos, «observado convertido» solo se marca donde la base lo dice. El cambio de año de campaña a año natural, las conversiones de unidad y las sumas de componentes aún no se distinguen y siguen contadas como observadas: no quiere decir que no haya conversiones.')}</p>` : '';

    const lede = L(v, 'lede_relleno');
    return `<h3 class="wk-h3 wk-h3--sep">${tx('Cómo se rellenan los huecos')}</h3>
      ${lede ? `<p class="wk-nota">${esc(lede)}</p>` : ''}
      ${conm}
      <h4 class="wk-h4">${tx('Observado, convertido o estimado')}</h4>
      ${clases}
      ${notaConv}
      ${rel.length ? `<h4 class="wk-h4">${tx('Método a método')}</h4>${filasM}
        <details class="wk-det"><summary>${tx('Qué es cada método')}</summary><div class="wk-narr">${metodos.map(fichaM).join('')}</div></details>` : ''}`;
}

function _ejemplos(v) {
    // Juan: «no poner FAOSTAT como ejemplo, solo de PDF»
    const ej = (v.ejemplos || []).filter(e => /^impreso/.test(e.ref_tipo || '') || (!e.ref_tipo && e.documento && /\.pdf/i.test(e.documento)));
    if (!ej.length) return `<h3 class="wk-h3">${tx('De dónde sale cada dato')}</h3><p class="wk-nota">${tx('La base aún no tiene ejemplos de esta variable sacados de una página impresa.')}</p>`;
    return `<h3 class="wk-h3">${tx('De dónde sale cada dato')}</h3>
      <p class="wk-nota">${tx('Casillas observadas elegidas por la base. Pincha una para ver documento, cuadro y página{x}.', { x: MODO === 'local' ? tx('; en este ordenador se abre además la página del PDF') : '' })}</p>
      <div class="wk-ejs">${ej.map((e, i) => `
        <button type="button" class="wk-ej" style="--i:${i}" data-wiki-ej="${esc(JSON.stringify(e))}">
          <span class="wk-ej__v">${e.valor_txt == null && e.licencia ? `<i>${tx('cifra no reproducida')}</i>` : esc(valorTxt(e.valor_txt))}</span>
          <span class="wk-ej__p">${esc(nomProd(e))} · ${e.anio}</span>
          <span class="wk-ej__f">${esc(etq(e.fuente))}${e.pdf_pagina || e.pagina ? ` · ${tx('p. {n}', { n: esc(e.pdf_pagina || e.pagina) })}` : ''}</span>
          <span class="wk-ej__r${MODO === 'local' && e.pdf_ruta ? ' on' : ''}">${MODO === 'local' && e.pdf_ruta ? (e.pdf_pagina ? tx('ver la página') : tx('ver la tabla')) : esc(REF_TIPO_CORTO[e.ref_tipo] || (e.documento ? tx('documento y página') : tx('referencia pendiente')))}</span>
        </button>`).join('')}</div>`;
}

// 2a · Qué cifra manda: regla de la base, cifras elegidas por fuente y, plegadas, todas las candidatas
function _parteDedup(v, doc) {
    const d = (EN && doc.en?.dedup) || doc.dedup || {};
    const mod = MODULO[_var];
    const regla = (d.texto || []).filter(p => !/^(Conflictos|Conflicts)/.test(p)).map(p => p.replace(/\s*(Cifras elegidas antes de 1961|Figures chosen before 1961):\s*$/, ''));
    const confl = (d.texto || []).find(p => /^(Conflictos|Conflicts)/.test(p));
    const eleg = (d.elegidas || doc.dedup?.elegidas || []).filter(x => !mod || x.modulo === mod);
    const maxE = Math.max(1, ...eleg.map(x => x.cifras));
    const cand = (doc.candidatas || []).filter(x => !mod || x.modulos.includes(mod));
    const y0 = Math.min(...cand.map(x => x.desde ?? 9999)), y1 = Math.max(...cand.map(x => x.hasta ?? 0));
    const pos = y => `${((y - y0) / Math.max(1, y1 - y0 + 1)) * 100}%`;
    const entran = cand.filter(x => x.entra).length;
    return `<h3 class="wk-h3">${tx('Qué cifra manda')}</h3>
      <p class="wk-nota">${tx('Antes de 1961 varias fuentes dan cifra para la misma casilla. La base se queda con una sola según una regla fija.')}</p>
      ${regla.length ? `<blockquote class="wk-regla"><span class="v5-k">${tx('Regla de la base')}</span>${regla.map(p => `<p>${esc(publico(p))}</p>`).join('')}</blockquote>` : PEND(tx('la regla de deduplicación de esta ficha.'))}
      ${eleg.length ? `<h3 class="wk-h3">${tx('Cifras elegidas antes de 1961')}${mod ? ` · ${esc(mTxt(mod))}` : ''}</h3>
        <div class="wk-eleg">${eleg.map((x, i) => `<div class="wk-eleg__f" style="--i:${i}"><span class="wk-eleg__t">${esc(x.fuente)}</span><span class="wk-eleg__b"><i style="width:${(x.cifras / maxE) * 100}%"></i></span><span class="wk-eleg__n">${tx('{n} cifras', { n: fmt(x.cifras) })} · ${x.desde}–${x.hasta}</span></div>`).join('')}</div>` : ''}
      ${cand.length ? `<details class="wk-det"><summary>${tx('Fuentes revisadas antes de 1961: {n} ({a} entran, {b} se apartan)', { n: cand.length, a: entran, b: cand.length - entran })}</summary>
        <p class="wk-nota">${tx('Pincha una fuente para ver si entra, cuántas casillas aporta y, si se aparta, por qué.')}</p>
        <div class="wk-cands">
          <div class="wk-cands__eje"><span></span><span>${y0}</span><span>${y1}</span></div>
          ${cand.map((x, i) => `<button type="button" class="wk-cand${x.entra ? ' is-in' : ' is-out'}" style="--i:${i}" data-wiki-cand="${i}">
              <span class="wk-cand__t">${esc(x.fuente)}</span>
              <span class="wk-cand__carril">${x.desde != null ? `<i style="left:${pos(x.desde)};width:calc(${pos(x.hasta + 1)} - ${pos(x.desde)})"></i>` : ''}</span>
              <span class="wk-cand__e">${x.entra ? tx('entra · {n}', { n: fmt(x.casillas ?? 0) }) : tx('se aparta')}</span>
            </button>`).join('')}
        </div>
        <div class="wk-cand-det" id="wk-cand-det" hidden></div></details>` : ''}
      ${confl ? `<p class="wk-nota wk-nota--c">${esc(confl)}</p>` : ''}`;
}

// Producto a producto (candidatas.csv de la base): qué fuentes había para cada producto y tramo y cuál se eligió.
// Al abrir uno, sus casillas con más de una fuente (candidatas_casillas_varias_fuentes.csv), año a año.
const _prodsDe = v => (v?.candidatas || []).filter(x => x.n > 1).sort((a, b) => (b.varias - a.varias) || (b.casillas - a.casillas));
function _productos(v) {
    const c = _prodsDe(v);
    const solo = (v.candidatas || []).filter(x => x.n <= 1).length;
    if (!(v.candidatas || []).length) return '';
    return `<h3 class="wk-h3">${tx('Producto a producto: {n} con varias fuentes', { n: c.length })}</h3>
      <p class="wk-nota">${tx('Para cada producto y tramo, las fuentes que daban cifra y cuál se quedó (en negro). Pincha uno para ver, año a año, la serie elegida; con los botones se añaden las otras fuentes, una o varias.')}${solo ? ' ' + tx('Otros {n} productos y tramos tienen una sola fuente.', { n: solo }) : ''}</p>
      ${c.length ? `<div class="wk-prods">${c.map((x, i) => {
          const k = `${x.producto}|${x.tramo}`;
          return `<button type="button" class="wk-prod" style="--i:${Math.min(i, 20)}" data-wiki-prod="${esc(k)}">
            <span class="wk-prod__t">${esc(shortItemLabel(x.producto))}<small>${esc(tramoTxt(x.tramo))}</small></span>
            <span class="wk-prod__f">${[...new Map(x.fuentes.map(f => [idsDe(f).join(';'), f])).entries()].map(([o, f]) => `<i class="${o === idsDe(x.elegida).join(';') ? 'on' : ''}" title="${esc(cita(f) || f)}">${esc(etq(f))}</i>`).join('')}</span>
            <span class="wk-prod__n">${tx('<b>{a}</b> de {b} casillas con varias', { a: fmt(x.varias ?? 0), b: fmt(x.casillas ?? 0) })}</span>
          </button>`;
      }).join('')}</div>` : ''}
      <div class="wk-prod-det" id="wk-prod-det" hidden></div>`;
}

async function _pintarProducto() {
    const det = _el?.querySelector('#wk-prod-det');
    if (!det) return;
    _el.querySelectorAll('.wk-prod').forEach(b => b.classList.toggle('on', b.dataset.wikiProd === _prod));
    const v = _doc?.variables?.[_var];
    // Juan: «extensible, pero uno extendido por defecto»
    if (_prod == null && !_prodCerrado) { const p0 = _prodsDe(v)[0]; if (p0) _prod = `${p0.producto}|${p0.tramo}`; }
    _el.querySelectorAll('.wk-prod').forEach(b => b.classList.toggle('on', b.dataset.wikiProd === _prod));
    const x = _prod ? (v?.candidatas || []).find(c => `${c.producto}|${c.tramo}` === _prod) : null;
    if (!x) { det.hidden = true; return; }
    const btn = _el.querySelector(`.wk-prod[data-wiki-prod="${CSS.escape(_prod)}"]`);
    if (btn) btn.after(det);
    det.hidden = false;
    const regla = L2(x, 'regla');
    det.innerHTML = `<p class="v5-k">${esc(tramoTxt(x.tramo))} · ${tx('{n} casillas', { n: fmt(x.casillas ?? 0) })}</p>
      <p class="wk-prod-det__t">${tx('{p}: gana {f}', { p: esc(shortItemLabel(x.producto)), f: esc(etq(x.elegida) || '—') })}</p>
      ${regla ? `<p class="wk-prod-det__r"><span>${tx('Por qué gana')}</span>${esc(publico(regla))}</p>` : ''}
      <div class="wk-prod-det__g" id="wk-prod-g"><p class="wk-nota">${tx('Cargando las casillas…')}</p></div>`;
    det.classList.remove('v5-enter'); void det.offsetWidth; det.classList.add('v5-enter');
    const todas = await _json(`${_iso}_casillas.json`);
    if (!_prod || `${x.producto}|${x.tramo}` !== _prod) return;
    // Copia pública: las ediciones b o c (_licencia, de publicar.py) van como serie aparte de su obra («obra~c»), con
    // la misma etiqueta y «solo referencia»; las demás ediciones de la obra conservan su cifra (FAOSTAT con su dataset
    // forestal, censos de Argentina a2 y c…).
    const licRaw = todas?._licencia || {};
    const claveObra = raw => { const o = idsDe(raw).join(';'); return licRaw[raw] ? `${o}~${licRaw[raw]}` : o; };
    const filas = (todas?.[`${_var}|${x.producto}|${x.tramo}`] || []).map(f => [f[0], claveObra(f[1]), ...f.slice(2)]);
    const host = det.querySelector('#wk-prod-g');
    if (!filas.length) { host.innerHTML = `<p class="wk-nota">${tx('La base no da casillas con más de una fuente para este producto y tramo.')}</p>`; return; }
    // Juan: «las series apartadas dejar fuera» y «botón para poner una o varias»: de entrada solo la serie elegida;
    // cada fuente apartada se añade (o se quita) con su botón.
    const elegidas = new Set(filas.filter(f => f[3]).map(f => f[1]));
    _casLic = {};
    Object.entries(licRaw).forEach(([k, c]) => { _casLic[claveObra(k)] = c; });
    // si la elegida es de solo referencia, de entrada se ven las fuentes que sí traen cifra
    const conCifra = new Set(filas.filter(f => f[2] != null).map(f => f[1]));
    const inicio = [...elegidas].some(f => conCifra.has(f)) ? elegidas : conCifra;
    if (!_serieOn || _serieOn.key !== _prod) _serieOn = { key: _prod, on: new Set(inicio.size ? inicio : elegidas) };
    _dibujarCasillas(host, filas, unid(v.unidad), elegidas);
}

// Copia pública (Juan, LAT-PUB-02 A): de las fuentes b y c la wiki da solo la referencia, sin la cifra impresa.
// publicar.py deja el valor en null y apunta la clase en «_licencia»; en local están todas las cifras.
let _casLic = {};
const LIC_TXT = { b: () => tx('Fuente que se cita y no se redistribuye: aquí va solo la referencia, sin su cifra.'),
    c: () => tx('Fuente con licencia aún sin decidir: aquí va solo la referencia, sin su cifra.') };

function _dibujarCasillas(host, filas, unidad, elegidas) {
    const fuentes = [...new Set(filas.map(f => f[1]))].sort((a, b) => elegidas.has(b) - elegidas.has(a));
    const color = s => CAT_COLORS[fuentes.indexOf(s) % CAT_COLORS.length];
    const on = _serieOn.on;
    host.innerHTML = `<div class="wk-series" role="group" aria-label="${tx('Fuentes que se ven')}">
        <span class="wk-series__k">${tx('Ver fuentes')}</span>
        ${fuentes.map(s => `<button type="button" class="wk-serie${on.has(s) ? ' on' : ''}${elegidas.has(s) ? ' is-el' : ''}" data-serie="${esc(s)}" style="--c:${color(s)}" title="${esc((cita(s) || s) + (_casLic[s] ? ' · ' + LIC_TXT[_casLic[s]]() : ''))}">
            <i></i>${esc(etq(s))}${elegidas.has(s) ? ` <small>${tx('elegida')}</small>` : ''}${_casLic[s] ? ` <small>${tx('solo referencia')}</small>` : ''}</button>`).join('')}
        ${fuentes.length > 1 ? `<button type="button" class="wk-serie wk-serie--todas" data-serie="*">${fuentes.every(s => on.has(s)) ? tx('Solo la elegida') : tx('Todas')}</button>` : ''}
      </div><div class="wk-series__g"></div>`;
    host.querySelectorAll('[data-serie]').forEach(b => b.addEventListener('click', ev => {
        ev.stopPropagation();
        const s = b.dataset.serie;
        if (s === '*') _serieOn.on = fuentes.every(f => on.has(f)) ? new Set(elegidas) : new Set(fuentes);
        else if (on.has(s)) { if (on.size > 1) on.delete(s); } else on.add(s);
        _dibujarCasillas(host, filas, unidad, elegidas);
    }));
    const g = host.querySelector('.wk-series__g');
    const pts = filas.filter(f => f[2] != null && _serieOn.on.has(f[1]));
    const W = g.clientWidth || host.clientWidth || 800, H = 240, m = { l: 64, r: 14, t: 12, b: 26 };
    const todos = filas.filter(f => f[2] != null);
    const soloRef = fuentes.filter(f => _casLic[f]);
    if (soloRef.length) {
        g.insertAdjacentHTML('beforebegin', `<p class="wk-nota">${[...new Set(soloRef.map(f => _casLic[f]))].sort().map(k => LIC_TXT[k]?.()).join(' ')} ${tx('La serie de la base, con la cita de cada casilla, está en el mapa, las líneas y la tabla.')}</p>`);
    }
    if (!todos.length) return;
    const x = d3.scaleLinear().domain(d3.extent(todos, f => f[0])).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(pts.length ? pts : todos, f => f[2]) || 1]).nice().range([H - m.b, m.t]);
    const svg = d3.select(g).append('svg').attr('width', W).attr('height', H).attr('class', 'wk-cas-svg');
    svg.append('g').attr('class', 'wk-cas-ax').attr('transform', `translate(0,${H - m.b})`)
        .call(d3.axisBottom(x).ticks(Math.min(12, (W - m.l) / 60)).tickFormat(d3.format('d')).tickSize(0)).select('.domain').remove();
    svg.append('g').attr('class', 'wk-cas-ax').attr('transform', `translate(${m.l},0)`)
        .call(d3.axisLeft(y).ticks(5).tickFormat(d => fmt(d)).tickSize(-(W - m.l - m.r))).call(s => s.select('.domain').remove());
    // una línea por fuente visible (la elegida, gruesa) y sus puntos
    for (const s of fuentes.filter(f => _serieOn.on.has(f))) {
        const serie = todos.filter(f => f[1] === s).sort((a, b) => a[0] - b[0]);
        svg.append('path').datum(serie).attr('class', 'wk-cas-linea' + (elegidas.has(s) ? ' is-el' : ''))
            .attr('stroke', color(s))
            .attr('d', d3.line().x(f => x(f[0])).y(f => y(f[2])).defined((f, i, a) => i === 0 || f[0] - a[i - 1][0] <= 1));
    }
    svg.append('g').selectAll('circle').data(pts.sort((a, b) => a[3] - b[3])).join('circle')
        .attr('cx', f => x(f[0])).attr('cy', f => y(f[2])).attr('r', f => f[3] ? 4.5 : 3.6)
        .attr('fill', f => f[3] ? color(f[1]) : '#fffaf0').attr('stroke', f => color(f[1])).attr('stroke-width', f => f[3] ? 1 : 1.8)
        .attr('class', 'wk-cas-p').style('animation-delay', (f, i) => `${Math.min(i * 5, 400)}ms`)
        .on('mousemove', (ev, f) => showTooltip(ev, { title: `${esc(etq(f[1]))} · ${f[0]}`, value: `<b>${fmt(f[2])}</b> ${esc(unidad)}`, sub: f[3] ? tx('Cifra elegida por la base') : (f[4] ? tx('Apartada: {m}', { m: esc(f[4]) }) : tx('Apartada por la regla')) }))
        .on('mouseleave', hideTooltip);
}

// 2 · Deduplicación y relleno de huecos (Juan, 3-dic-2026: «tal vez en misma sección deduplicación y gap filling…
// jerarquía de deduplicación y qué se usa, luego métodos de gap filling, y luego gráfica con buscador por cultivos con
// fuente y gap filling seleccionable»)
function _seccionDedupRelleno(v, doc) {
    return `<section class="wk-sec" id="wk-s2"><h2 class="wk-h"><i class="wk-h__n">2</i>${tx('Deduplicación y relleno de huecos')}</h2>
      ${_parteDedup(v, doc)}
      ${_parteRelleno(v, doc)}
      ${_explorador()}
    </section>`;
}

// ── Producto a producto: la serie de la base con la procedencia de cada año (fuente o método), las otras fuentes que
// daban cifra (casillas con varias) y los estimados, que se pueden quitar. Datos que ya usa el visor: data/<tema>.json
// (valores de los 20 productos principales de cada país), data/procedencia/<tema>/<ISO3>.json y codigos.json (de dónde
// sale cada casilla, todos los productos) y <ISO3>_casillas.json de la Metodología. Nada se calcula.
const EXP = { cultivos_produccion: ['agriculture', 'production'], cultivos_superficie: ['agriculture', 'area'],
    cultivos_rendimiento: ['agriculture', 'yield'], ganado_cabezas: ['livestock', 'heads'], ganado_produccion: ['livestock', 'animal_t'] };
let _exp = null;          // producto abierto
let _expRel = true;       // se ven los años estimados
let _expFu = null;        // {key, on: Set} otras fuentes visibles
const _cacheData = new Map();
const _jsonData = url => {
    if (!_cacheData.has(url)) _cacheData.set(url, fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null));
    return _cacheData.get(url);
};
const COL_FUENTE = ['#5f6e40', '#4f7f8c', '#9a6fa0', '#3f6e78', '#7d8a5c', '#6b5b49', '#24525c', '#a3b07a', '#8fb3bb', '#5c4a6e'];

function _explorador() {
    if (!EXP[_var]) return '';
    return `<h3 class="wk-h3 wk-h3--sep">${tx('Producto a producto')}</h3>
      <p class="wk-nota">${tx('Elige un producto. La línea es la serie de la base; cada punto dice de dónde sale ese año: lleno, cifra de una fuente; hueco, estimado con el método que se dice. Con los botones se añaden las otras fuentes que daban cifra o se quitan los estimados.')}</p>
      <div class="wk-bus"><input type="search" class="wk-bus__i" id="wk-bus-i" list="wk-bus-l" placeholder="${tx('Buscar producto…')}" autocomplete="off"><datalist id="wk-bus-l"></datalist>
        <div class="wk-bus__top" id="wk-bus-top"></div></div>
      <div class="wk-exp" id="wk-exp"><p class="wk-nota">${tx('Cargando…')}</p></div>`;
}

function _valoresDe(datos, tema, campo, iso) {
    const out = new Map();
    const ent = datos?.countries?.[iso];
    if (!ent) return out;
    const years = datos.years || [];
    const add = (n, arr) => {
        if (!Array.isArray(arr)) return;
        const tot = arr.slice(-30).reduce((a, x) => a + (Number.isFinite(x) ? x : 0), 0);
        out.set(n, { y0: years[0], arr, tot });
    };
    if (tema === 'agriculture') (ent.topItems || []).forEach(it => add(it.name, it[campo]));
    else Object.entries(ent.bySpecies || {}).forEach(([n, o]) => add(n, o?.[campo]));
    return out;
}

// [año, índice de codigos.json] de una serie por tramos [n1, c1, n2, c2, …] desde y0 (c puede ser lista: el primero)
function _codigosAnio(y0, serie) {
    const out = [];
    let y = y0;
    for (let k = 0; k < (serie || []).length; k += 2) {
        const n = serie[k], c = serie[k + 1];
        for (let j = 0; j < n; j++, y++) if (c != null) out.push([y, Array.isArray(c) ? c[0] : c]);
    }
    return out;
}

async function _pintarExplorador() {
    const host = _el?.querySelector('#wk-exp');
    if (!host || !EXP[_var]) return;
    const [tema, campo] = EXP[_var];
    const iso = _iso, vr = _var;
    const [proc, cods, datos, cas] = await Promise.all([_jsonData(`data/procedencia/${tema}/${iso}.json`),
        _jsonData('data/procedencia/codigos.json'), _jsonData(`data/${tema}.json`), _json(`${iso}_casillas.json`)]);
    if (_iso !== iso || _var !== vr || !host.isConnected) return;
    const series = proc?.i?.[campo] || {};
    const vals = _valoresDe(datos, tema, campo, iso);
    const nombres = Object.keys(series);
    if (!nombres.length || !cods) { host.innerHTML = `<p class="wk-nota">${tx('La base no da la procedencia por producto de esta variable.')}</p>`; return; }
    const peso = n => vals.get(n)?.tot || 0;
    nombres.sort((a, b) => peso(b) - peso(a) || shortItemLabel(a).localeCompare(shortItemLabel(b), LOCALE));
    if (!_exp || !nombres.includes(_exp)) _exp = nombres[0];
    const dl = _el.querySelector('#wk-bus-l');
    if (dl) dl.innerHTML = nombres.map(n => `<option value="${esc(shortItemLabel(n))}">`).join('');
    const inp = _el.querySelector('#wk-bus-i');
    if (inp) {
        inp.value = '';
        inp.onchange = () => {
            const q = inp.value.trim().toLowerCase();
            if (!q) return;
            const n = nombres.find(x => shortItemLabel(x).toLowerCase() === q) || nombres.find(x => shortItemLabel(x).toLowerCase().includes(q) || x.toLowerCase().includes(q));
            if (n) { _exp = n; _expFu = null; _pintarExplorador(); }
        };
    }
    const top = nombres.slice(0, 10);
    if (!top.includes(_exp)) top.push(_exp);
    const topEl = _el.querySelector('#wk-bus-top');
    if (topEl) topEl.innerHTML = top.map(n => `<button type="button" class="wk-chip${n === _exp ? ' on' : ''}" data-wiki-exp="${esc(n)}">${htmlPicto(n, { tam: 16 })}${esc(shortItemLabel(n))}</button>`).join('');

    // de dónde sale cada año
    const anios = _codigosAnio(proc.y0, series[_exp]).map(([y, i]) => ({ y, c: cods.codigos[i] || {} })).filter(d => d.c.k === 'f' || d.c.k === 'm');
    const lab = c => `${(EN && c.en) || c.e || c.c || ''}${c.l === 'b' ? ' †' : c.l === 'c' ? ' ‡' : ''}`;
    const fuentesP = [...new Set(anios.filter(d => d.c.k === 'f').map(d => d.c.c))];
    const colF = c => COL_FUENTE[fuentesP.indexOf(c.c) % COL_FUENTE.length];
    const colM = c => colorMetodo(c.e || '');
    const colD = d => (d.c.k === 'f' ? colF(d.c) : colM(d.c));
    // otras fuentes que daban cifra (casillas con varias fuentes, todos los tramos del producto)
    const licRaw = cas?._licencia || {};
    const claveObra = raw => { const o = idsDe(raw).join(';'); return licRaw[raw] ? `${o}~${licRaw[raw]}` : o; };
    const filas = Object.entries(cas || {}).filter(([k]) => k.startsWith(`${_var}|${_exp}|`)).flatMap(([, fs]) => fs).map(f => [f[0], claveObra(f[1]), f[2], f[3]]);
    const otras = [...new Set(filas.filter(f => !f[3]).map(f => f[1]))];
    if (!_expFu || _expFu.key !== `${_iso}|${_var}|${_exp}`) _expFu = { key: `${_iso}|${_var}|${_exp}`, on: new Set() };
    const colO = o => CAT_COLORS[(otras.indexOf(o) + 3) % CAT_COLORS.length];
    const val = vals.get(_exp);
    const uni = unid(_doc?.variables?.[_var]?.unidad);

    const nF = c => anios.filter(d => d.c === c).length;
    const ley = (arr, col) => [...new Set(arr.map(d => d.c))].map(c => `<span class="wk-exp-l"><i style="background:${col(c)}"></i>${esc(lab(c))} <small>${tx('{n} años', { n: nF(c) })}</small></span>`).join('');
    const est = anios.filter(d => d.c.k === 'm');
    host.innerHTML = `<div class="wk-exp-cab"><b>${htmlPicto(_exp, { tam: 22 })}${esc(shortItemLabel(_exp))}</b>
        <div class="wk-series" role="group">
          ${est.length ? `<button type="button" class="wk-serie${_expRel ? ' on' : ''}" data-exp-rel style="--c:#c0552e"><i></i>${tx('Estimados')} <small>${tx('{n} años', { n: est.length })}</small></button>` : ''}
          ${otras.map(o => `<button type="button" class="wk-serie${_expFu.on.has(o) ? ' on' : ''}" data-exp-fu="${esc(o)}" style="--c:${colO(o)}"><i></i>${esc(etq(o))}${o.includes('~') ? ` <small>${tx('solo referencia')}</small>` : ''}</button>`).join('')}
        </div></div>
      ${val ? '<div class="wk-exp-g"></div>' : `<p class="wk-nota">${tx('El visor no trae la serie de este producto (solo la de los 20 principales de cada país); abajo, de dónde sale cada año.')}</p>`}
      <div class="wk-tira-c"></div>
      <div class="wk-exp-ley"><div><span class="v5-k">${tx('Cifra de fuente')}</span>${ley(anios.filter(d => d.c.k === 'f'), colF) || '—'}</div>
        <div><span class="v5-k">${tx('Estimado con')}</span>${ley(est, colM) || '—'}</div></div>`;
    host.querySelector('[data-exp-rel]')?.addEventListener('click', () => { _expRel = !_expRel; _pintarExplorador(); });
    host.querySelectorAll('[data-exp-fu]').forEach(b => b.addEventListener('click', () => {
        const o = b.dataset.expFu;
        if (_expFu.on.has(o)) _expFu.on.delete(o); else _expFu.on.add(o);
        _pintarExplorador();
    }));
    if (!anios.length) return;
    const W = host.clientWidth || 800, m = { l: 66, r: 14, t: 10, b: 24 };
    const ys = anios.map(d => d.y);
    const x = d3.scaleLinear().domain([Math.min(...ys), Math.max(...ys) + 1]).range([m.l, W - m.r]);
    const tip = (ev, d, v) => showTooltip(ev, { title: `${esc(shortItemLabel(_exp))} · ${d.y}`, value: v != null ? `<b>${fmt(v)}</b> ${esc(uni)}` : '',
        sub: d.c.k === 'f' ? `${tx('Cifra de')} ${esc(lab(d.c))}` : `${tx('Estimado')}: ${esc(lab(d.c))}` });
    if (val) {
        const H = 250;
        const vAt = y => { const i = y - val.y0; const v = val.arr[i]; return Number.isFinite(v) ? v : null; };
        const pts = anios.map(d => ({ ...d, v: vAt(d.y) })).filter(d => d.v != null && (_expRel || d.c.k === 'f'));
        const otrasPts = filas.filter(f => _expFu.on.has(f[1]) && f[2] != null && !f[3]);
        const maxY = d3.max([...pts.map(d => d.v), ...otrasPts.map(f => f[2])]) || 1;
        const y = d3.scaleLinear().domain([0, maxY]).nice().range([H - m.b, m.t]);
        const svg = d3.select(host.querySelector('.wk-exp-g')).append('svg').attr('width', W).attr('height', H).attr('class', 'wk-cas-svg');
        svg.append('g').attr('class', 'wk-cas-ax').attr('transform', `translate(0,${H - m.b})`)
            .call(d3.axisBottom(x).ticks(Math.min(12, (W - m.l) / 60)).tickFormat(d3.format('d')).tickSize(0)).select('.domain').remove();
        svg.append('g').attr('class', 'wk-cas-ax').attr('transform', `translate(${m.l},0)`)
            .call(d3.axisLeft(y).ticks(5).tickFormat(d => fmt(d)).tickSize(-(W - m.l - m.r))).call(g => g.select('.domain').remove());
        const linea = anios.map(d => ({ y: d.y, v: vAt(d.y) })).filter(d => d.v != null);
        svg.append('path').datum(linea).attr('class', 'wk-exp-linea')
            .attr('d', d3.line().x(d => x(d.y + 0.5)).y(d => y(d.v)).defined((d, i, a) => i === 0 || d.y - a[i - 1].y <= 1));
        otras.filter(o => _expFu.on.has(o)).forEach(o => {
            const sr = otrasPts.filter(f => f[1] === o).sort((a, b) => a[0] - b[0]);
            svg.append('path').datum(sr).attr('class', 'wk-exp-otra').attr('stroke', colO(o))
                .attr('d', d3.line().x(f => x(f[0] + 0.5)).y(f => y(f[2])).defined((f, i, a) => i === 0 || f[0] - a[i - 1][0] <= 1));
            svg.append('g').selectAll('rect').data(sr).join('rect').attr('class', 'wk-exp-otra-p')
                .attr('x', f => x(f[0] + 0.5) - 3).attr('y', f => y(f[2]) - 3).attr('width', 6).attr('height', 6).attr('fill', colO(o))
                .on('mousemove', (ev, f) => showTooltip(ev, { title: `${esc(etq(o))} · ${f[0]}`, value: `<b>${fmt(f[2])}</b> ${esc(uni)}`, sub: tx('Otra fuente que daba cifra; la base no la eligió') }))
                .on('mouseleave', hideTooltip);
        });
        svg.append('g').selectAll('circle').data(pts).join('circle')
            .attr('cx', d => x(d.y + 0.5)).attr('cy', d => y(d.v)).attr('r', d => (d.c.k === 'f' ? 3.6 : 3.2))
            .attr('fill', d => (d.c.k === 'f' ? colD(d) : '#fffaf0')).attr('stroke', colD).attr('stroke-width', d => (d.c.k === 'f' ? 0.8 : 1.6))
            .attr('class', 'wk-cas-p').style('animation-delay', (d, i) => `${Math.min(i * 4, 400)}ms`)
            .on('mousemove', (ev, d) => tip(ev, d, d.v)).on('mouseleave', hideTooltip);
    }
    // tira de procedencia: un rectángulo por año (color de la fuente o del método)
    const TH = 16;
    const tira = d3.select(host.querySelector('.wk-tira-c')).append('svg').attr('width', W).attr('height', TH + 22).attr('class', 'wk-tira');
    tira.append('text').attr('x', m.l - 8).attr('y', TH / 2 + 4).attr('text-anchor', 'end').attr('class', 'wk-ax').text(tx('De dónde'));
    tira.selectAll('rect').data(anios.filter(d => _expRel || d.c.k === 'f')).join('rect')
        .attr('x', d => x(d.y)).attr('width', d => Math.max(1, x(d.y + 1) - x(d.y) - 0.5)).attr('y', 0).attr('height', TH)
        .attr('fill', colD).attr('opacity', d => (d.c.k === 'f' ? 1 : 0.6))
        .on('mousemove', (ev, d) => tip(ev, d, val ? val.arr[d.y - val.y0] : null)).on('mouseleave', hideTooltip);
    if (!val) {
        tira.append('g').attr('class', 'wk-cas-ax').attr('transform', `translate(0,${TH + 2})`)
            .call(d3.axisBottom(x).ticks(Math.min(12, (W - m.l) / 60)).tickFormat(d3.format('d')).tickSize(0)).select('.domain').remove();
    }
}

// 3 · De dónde sale cada dato (Juan, 3-dic-2026: «se pone después y que se meta la página de pdf suelta, esto sí es
// legal. solo de pdfs»): solo ejemplos de páginas impresas; la página se ve si la fuente es a1 o a2 (pagina_img, de
// build_wiki_fichas.py); de las b y c, la referencia.
const _ejemplosPdf = v => (v.ejemplos || []).filter(e => /^impreso/.test(e.ref_tipo || '') || (!e.ref_tipo && e.documento && /\.pdf/i.test(e.documento)));
function _seccionEjemplos(ej) {
    if (!ej.length) return '';
    return `<section class="wk-sec" id="wk-s3"><h2 class="wk-h"><i class="wk-h__n">3</i>${tx('De dónde sale cada dato')}</h2>
      <p class="wk-nota">${tx('Cifras observadas que la base enseña como ejemplo. Pincha una para ver la página del PDF de donde sale; de las fuentes que no se pueden redistribuir, solo la referencia.')}</p>
      <div class="wk-ejs">${ej.map((e, i) => {
          const pag = e.pagina_img || (MODO === 'local' && e.pdf_ruta);
          return `<button type="button" class="wk-ej" style="--i:${i}" data-wiki-ej="${esc(JSON.stringify(e))}">
            <span class="wk-ej__v">${e.valor_txt == null && e.licencia ? `<i>${tx('cifra no reproducida')}</i>` : esc(valorTxt(e.valor_txt))}</span>
            <span class="wk-ej__p">${esc(nomProd(e))} · ${e.anio}</span>
            <span class="wk-ej__f">${esc(etq(e.fuente))}${e.pdf_pagina || e.pagina ? ` · ${tx('p. {n}', { n: esc(e.pdf_pagina || e.pagina) })}` : ''}</span>
            <span class="wk-ej__r${pag ? ' on' : ''}">${pag ? tx('ver la página') : tx('solo la referencia')}</span>
          </button>`;
      }).join('')}</div>
    </section>`;
}

// 5 · Correcciones clave y plausibilidad (Juan: «en la última algo de correcciones clave… o la plausibilidad, el resto
// y con ejemplos»): ajustes de la base para este país y variable, por tipo y con sus casos; las limitaciones, plegadas.
function _seccionCorrecciones(doc, limit) {
    const fronteras = L(doc, 'fronteras') || [];
    return `<section class="wk-sec" id="wk-s5"><h2 class="wk-h"><i class="wk-h__n">5</i>${tx('Correcciones clave y plausibilidad')}</h2>
      <p class="wk-nota">${tx('Lo que la base corrige a mano o ajusta porque una cifra no es plausible: topes, costuras entre fuentes, ceros con prueba, series fuera del panel. Pincha un tipo para ver los casos.')}</p>
      <div id="wk-aj"></div>
      ${fronteras.length ? `<div class="wk-regla wk-regla--s"><span class="v5-k">${tx('Fronteras')}</span>${fronteras.map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
      ${limit.length ? `<details class="wk-det"><summary>${tx('Límites que declara la base ({n})', { n: limit.length })}</summary><ul class="wk-lista">${limit.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}
    </section>`;
}

// Variables agrupadas por tema (Juan, 2-dic-2026: «no distingue países de variables»): el tema una vez, encima de
// sus variables, y los países aparte como lista de nombres
function _gruposVars(doc) {
    const grupos = [];
    for (const [id, l, g] of VARS.filter(([id]) => doc.variables[id])) {
        let gr = grupos.find(x => x.g === g);
        if (!gr) grupos.push(gr = { g, vs: [] });
        gr.vs.push([id, l]);
    }
    return grupos.map(gr => `<div class="wk-vgr"><small class="wk-vgr__k">${gr.g}</small><div class="wk-vgr__b">${gr.vs.map(([id, l]) =>
        `<button type="button" class="wk-var${id === _var ? ' on' : ''}" data-wiki-var="${id}">${l}</button>`).join('')}</div></div>`).join('');
}

// Anexo metodológico: las reglas de la base en general (ajustes_metodo de la capataz, sin referencias internas)
function _anexo() {
    const ajM = ajMetodo();
    if (!ajM.length) return '';
    return `<section class="wk-sec" id="wk-anexo"><h2 class="wk-h"><i class="wk-h__n">A</i>${tx('Anexo metodológico')}</h2>
      <p class="wk-lede">${tx('Las reglas con las que la base elige, convierte, rellena y corrige las cifras, iguales para todos los países. Lo que cambia de un país a otro está en cada sección de arriba.')}</p>
      <div class="wk-anexo">${ajM.map((s, i) => `<section class="wk-anexo__s" style="--i:${i}"><h3><span class="wk-anexo__n">${String(i + 1).padStart(2, '0')}</span>${esc(publico(s.titulo))}</h3><div class="wk-anexo__t">${s.texto.map(p => `<p>${esc(publico(p))}</p>`).join('')}</div></section>`).join('')}</div>
    </section>`;
}

// Referencias completas de todas las fuentes de la ficha (Juan), con su etiqueta corta
function _bibliografia(doc) {
    const ids = new Set();
    for (const v of Object.values(doc.variables || {})) {
        (v.fuentes || []).forEach(f => ids.add(f.id));
    }
    const filas = [...ids].flatMap(i => String(i).split(';').map(s => s.trim())).filter(Boolean);
    // regla de la capataz: las fuentes de fuentes_por_pais de este país, por etiqueta (sin repetir la misma cita)
    const vistos = new Set();
    const unicos = [...new Set(filas)].map(i => ({ id: i, e: etq(i), tipo: _ref(i)?.tipo, c: L2(_ref(i), 'cita'), sinFicha: /sin ficha/i.test(_ref(i)?.cita || ''), bib: _ref(i)?.en_bib !== false }))
        .filter(r => r.bib && r.tipo !== 'estimación')
        .map(r => ({ ...r, c: r.c && !r.sinFicha ? publico(r.c) : null }))
        .filter(r => { const k = (r.c || r.e); if (vistos.has(k)) return false; vistos.add(k); return true; })
        .sort((a, b) => (a.c || a.e).localeCompare(b.c || b.e, EN ? 'en' : 'es'));
    if (!unicos.length) return '';
    return `<section class="wk-sec" id="wk-ref"><h2 class="wk-h"><i class="wk-h__n">§</i>${tx('Referencias')}</h2>
      <p class="wk-nota">${tx('Las fuentes de las que salen las cifras de esta ficha. Donde la base aún no ha verificado una parte de la cita, se dice «por completar».')}</p>
      <ul class="wk-bib">${(() => { const ya = new Set(); return unicos.map(r => { const id = refId(r.id); const a = ya.has(id) ? '' : ` id="${id}"`; ya.add(id); return `<li${a}>${r.c ? esc(r.c) : `${esc(r.e)}. <i>${tx('Referencia por completar.')}</i>`}</li>`; }).join(''); })()}</ul>
    </section>`;
}

// Ajustes de este país para la variable (ajustes.csv de la base), por tipo
function _pintarAjustes() {
    const host = _el?.querySelector('#wk-aj');
    if (!host) return;
    const aj = (_doc?.ajustes || []).filter(a => String(a.variable || '').split(';').includes(_var));
    if (!aj.length) { host.innerHTML = `<p class="wk-nota">${tx('La base no anota ajustes de {p} para esta variable.', { p: esc(nombrePais(_iso)) })}</p>`; return; }
    const tipoEn = new Map();   // nombre que se pinta de cada tipo (la clave sigue siendo el español)
    aj.forEach(a => { if (!tipoEn.has(a.tipo)) tipoEn.set(a.tipo, L2(a, 'tipo')); });
    const tipos = d3.rollups(aj, g => ({ n: g.length, cas: d3.sum(g, a => a.casillas || 0) }), a => a.tipo).sort((a, b) => b[1].n - a[1].n);
    const sel = _ajTipo && tipos.some(([k]) => k === _ajTipo) ? _ajTipo : null;
    const filas = sel ? aj.filter(a => a.tipo === sel) : [];
    const ver = _ajTodos ? filas : filas.slice(0, 25);
    host.innerHTML = `<p class="wk-aj__k">${tx('En {p}: {n} ajustes anotados. Pincha un tipo para verlos uno a uno.', { p: esc(nombrePais(_iso)), n: fmt(aj.length) })}</p>
      <div class="wk-aj__tipos">${tipos.map(([k, s], i) => `<button type="button" class="wk-aj__t${k === sel ? ' on' : ''}" style="--i:${i}" data-wiki-aj="${esc(k)}"><b>${fmt(s.n)}</b>${esc(tipoEn.get(k))}<small>${tx('{n} casillas', { n: fmt(s.cas) })}</small></button>`).join('')}</div>
      ${sel ? `<div class="wk-aj__tabla v5-enter"><table><thead><tr><th>${tx('Producto')}</th><th>${tx('Años')}</th><th>${tx('Casillas')}</th><th>${tx('Motivo')}</th></tr></thead><tbody>
        ${ver.map(a => `<tr><td>${esc(shortItemLabel(a.producto || ''))}</td><td>${esc(a.anios || '')}</td><td>${a.casillas != null ? fmt(a.casillas) : ''}</td><td>${esc(publico(L2(a, 'motivo') || ''))}</td></tr>`).join('')}
        </tbody></table>${filas.length > ver.length ? `<button type="button" class="wk-aj__mas" data-wiki-aj-todos>${tx('Ver los {n}', { n: fmt(filas.length) })}</button>` : ''}</div>` : ''}`;
}

function _pintarCandidata() {
    const det = _el?.querySelector('#wk-cand-det');
    if (!det) return;
    const mod = MODULO[_var];
    const cand = (_doc?.candidatas || []).filter(x => !mod || x.modulos.includes(mod));
    _el.querySelectorAll('.wk-cand').forEach(b => b.classList.toggle('on', b.dataset.wikiCand === _cand));
    const x = _cand != null ? cand[+_cand] : null;
    if (!x) { det.hidden = true; return; }
    det.hidden = false;
    det.innerHTML = `<p class="v5-k">${x.entra ? tx('Entra en la base') : tx('Se aparta')}</p>
      <p class="wk-cand-det__t">${esc(x.fuente)}</p>
      <dl><dt>${tx('Años')}</dt><dd>${x.desde ?? '—'}–${x.hasta ?? '—'}</dd><dt>${tx('Temas')}</dt><dd>${esc(x.modulos.map(mTxt).join(', '))}</dd>
      <dt>${tx('Casillas usadas')}</dt><dd>${fmt(x.casillas ?? 0)}</dd>${x.motivo ? `<dt>${tx('Por qué no')}</dt><dd>${esc(x.motivo)}</dd>` : ''}
      <dt>${tx('Dónde está')}</dt><dd><code>${esc(x.ruta)}</code></dd></dl>`;
    det.classList.remove('v5-enter'); void det.offsetWidth; det.classList.add('v5-enter');
}

function _modal(html, clase = '') {
    document.querySelector('.wk-modal')?.remove();
    const m = document.createElement('div');
    m.className = 'wk-modal';
    m.innerHTML = `<div class="wk-modal__caja ${clase}" role="dialog" aria-modal="true"><button type="button" class="wk-modal__x" aria-label="${tx('Cerrar')}">×</button>${html}</div>`;
    const k = ev => { if (ev.key === 'Escape') cerrar(); };
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', k); };
    m.addEventListener('click', ev => { if (ev.target === m || ev.target.closest('.wk-modal__x')) cerrar(); });
    document.addEventListener('keydown', k);
    document.body.appendChild(m);
}

// vocabulario de referencia de la 1.11 (capataz, 1-dic-2026)
const REF_NIVEL = { pagina_exacta: tx('página exacta'), rango_de_paginas: tx('rango de páginas'), edicion: tx('edición completa'),
    digital: tx('base digital'), sin_traza: tx('sin traza') };
const REF_TIPO = { impreso_pdf: tx('impreso: página del PDF'), impreso_pdf_tabla: tx('impreso: PDF de la tabla y rango de páginas'),
    impreso_pdf_pagina_sin_confirmar: tx('impreso: página sin confirmar'), excel_hoja_celda: tx('hoja de cálculo (hoja y celda)'),
    digital_base: tx('base digital'), sin_referencia_por_casilla: tx('sin referencia por casilla todavía') };

function _abrirEjemplo(e) {
    _modal(`
        <p class="v5-k">${tx('Origen de la cifra')}</p>
        ${e.valor_txt == null && e.licencia ? `<p class="wk-nota">${LIC_TXT[e.licencia]?.() || ''}</p>` : `<p class="wk-modal__v">${esc(valorTxt(e.valor_txt))}</p>`}
        <p class="wk-modal__p">${esc(nomProd(e))} · ${e.anio}</p>
        <dl>
          <dt>${tx('Fuente')}</dt><dd><b>${esc(etq(e.fuente))}</b>${cita(e.fuente) ? `<br><small>${esc(cita(e.fuente))}</small>` : ''}</dd>
          <dt>${tx('Documento')}</dt><dd>${e.documento ? esc(e.documento) : `<i>${tx('pendiente: referencia por casilla')}</i>`}</dd>
          ${e.cuadro ? `<dt>${tx('Cuadro')}</dt><dd>${esc(e.cuadro)}</dd>` : ''}
          ${e.pagina_impresa ? `<dt>${tx('Página impresa')}</dt><dd>${esc(e.pagina_impresa)}</dd>` : ''}
          <dt>${e.pdf_pagina ? tx('Página del PDF') : tx('Página')}</dt><dd>${e.pdf_pagina || e.pagina ? esc(e.pdf_pagina || e.pagina) : `<i>${tx('pendiente')}</i>`}</dd>
          ${e.cifra_impresa ? `<dt>${tx('Cifra impresa')}</dt><dd>${esc(e.cifra_impresa)}${e.cifra_en_pagina === 'si' ? ` <small>${tx('(comprobada en la página)')}</small>` : ''}</dd>` : ''}
          ${e.ref_tipo && !e.ref_nivel ? `<dt>${tx('Referencia')}</dt><dd>${esc(REF_TIPO[e.ref_tipo] || e.ref_tipo)}${e.ref_detalle ? '<br><small>' + esc(e.ref_detalle) + '</small>' : ''}</dd>` : ''}
          ${e.ref_nivel ? `<dt>${tx('Precisión')}</dt><dd>${esc(REF_NIVEL[e.ref_nivel] || e.ref_nivel)}${e.ref_tipo ? ' · ' + esc(REF_TIPO[e.ref_tipo] || e.ref_tipo) : ''}</dd>` : ''}
          ${e.ref_motivo ? `<dt>${tx('Nota')}</dt><dd>${esc(e.ref_motivo)}</dd>` : ''}
        </dl>
        ${_paginaFuente(e)}`);
}

// Imágenes de fuente (firma de Juan LAT-VISOR-IMAGENES-0112 C): en el visor público ninguna; en el local
// (build/v2/servir_local.py) la página del PDF de 02 se lee en el momento, sin copias dentro del visor.
function _paginaFuente(e) {
    if (MODO !== 'local') {
        return e.pagina_img ? `<p class="v5-k">${tx('Página de la fuente')}</p><img class="wk-recorte" src="${esc(e.pagina_img)}" alt="${tx('Página {p} de {r}', { p: esc(e.pdf_pagina), r: esc(e.documento || '') })}" loading="lazy">` : '';
    }
    // capataz: impreso_pdf abre la página exacta; impreso_pdf_tabla, la primera página del PDF de la tabla entera
    const tabla = e.ref_tipo === 'impreso_pdf_tabla';
    const pag = e.pdf_pagina || (tabla && e.pdf_ruta ? 1 : null);
    if (!e.pdf_ruta || !pag) {
        return `<div class="wk-recorte wk-recorte--pend">${tx('La base aún no dice qué PDF y qué página abrir para esta cifra.')}</div>`;
    }
    const src = `api/fuente/pagina?ruta=${encodeURIComponent(e.pdf_ruta)}&p=${encodeURIComponent(pag)}`;
    return `<p class="v5-k">${tabla ? tx('Primera página de la tabla entera{x}; la cifra está en alguna de sus páginas', { x: e.pagina_impresa ? tx(' (páginas impresas {n})', { n: esc(e.pagina_impresa) }) : '' }) : tx('Página de la fuente')} ${tx('(solo en este ordenador)')}</p>
        <img class="wk-recorte" src="${esc(src)}" alt="${tx('Página {p} de {r}', { p: esc(e.pdf_pagina), r: esc(e.pdf_ruta) })}">`;
}

function _abrirFigura(src, pie) {
    _modal(`<img class="wk-fig-grande" src="${esc(src)}" alt="${esc(pie)}"><p class="wk-fig-pie">${esc(pie)}</p>`, 'wk-modal__caja--fig');
}

function _enlazarTooltips(v) {
    _el.querySelectorAll('[data-tt]').forEach(s => {
        const d = JSON.parse(s.dataset.tt);
        s.addEventListener('mousemove', ev => {
            if (d.c != null) {
                showTooltip(ev, { title: d.t, value: tx('<b>{p}</b> de {e}', { p: pctTxt(d.c * 100), e: esc(String(L(v, 'etiqueta') || '').toLowerCase()) }), sub: d.tr });
            } else {
                const val = d.campo === 'volumen' ? `${fmt(d.n)} ${esc(unid(v.unidad))}` : tx('{n} casillas', { n: fmt(d.n) });
                showTooltip(ev, { title: d.t, value: `<b>${val}</b> (${Math.round((d.n / d.tot) * 100)}${PC})`, sub: d.tr });
            }
        });
        s.addEventListener('mouseleave', hideTooltip);
    });
}
