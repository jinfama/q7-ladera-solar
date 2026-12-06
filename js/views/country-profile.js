/* country-profile.js - Perfil de país como informe que se lee haciendo scroll (v2, 1-dic-2026).

   Juan: «en selección de país, mal aprovechado el espacio, mejora» y «mejor que salga un informe como lo de
   Andalucía: indicadores clave, por cultivos, etc.». Estructura tomada de la ficha de municipio del Atlas de
   Andalucía (secciones numeradas, tarjetas con su serie y su marca de fuente/estimada), con la paleta v2:
     cabecera con el país y sus indicadores clave · 01 cultivos, producto a producto · 02 ganado por especie ·
     03 usos del suelo · 04 comercio agrario, directo y por socios · 05 calidad del dato · 06 metodología.

   Nada estimado en el visor: cada cifra es la de data/*.json. Las partes («% del total») son parte / total del mismo
   año y lo dicen. La marca de calidad es <campo>_est de la base (0 = de fuente, 100 = estimada). Cada tarjeta tiene
   su propia escala, así que la caña (60-80 t/ha) ya no aplasta al resto de rendimientos.
   No se suman especies distintas (cabezas de gallinas con vacas) ni se da un «rendimiento medio» de cultivos
   distintos: no significan nada. */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { COUNTRIES, REGIONS, SEQ_COLORS, fmt, shortItemLabel, partnerLabel } from '../utils.js?v=20260908b';
import { showTooltip, hideTooltip } from '../components/tooltip.js?v=20260908b';
import { t, LOCALE } from '../i18n.js';

let _root = null;
let _token = 0;
let _cropMetric = 'production';
let _ctx = null;          // { iso, year, data... } del informe pintado
let _resizeTimer = null;

const CROP_METRICS = [
    { id: 'production', label: 'Producción', unit: 't', est: 'production_est' },
    { id: 'area', label: 'Superficie', unit: 'ha', est: 'area_est' },
    { id: 'yield', label: 'Rendimiento', unit: 't/ha', est: 'yield_est' },
];
const LANDUSE = [
    { id: 'cropland', label: 'Tierra de cultivo', color: '#d39a2c' },
    { id: 'pasture', label: 'Pastos', color: '#7d8a5c' },
    { id: 'forest', label: 'Bosque', color: '#3f6e78' },
    { id: 'other_natural', label: 'Otra vegetación natural', color: '#b98a3e' },
    { id: 'urban', label: 'Urbano', color: '#8c3a1d' },
];
const ANIMAL_PRODUCTS = new Set(['Bovine Meat', 'Eggs', 'Milk - Excluding Butter', 'Mutton & Goat Meat', 'Pigmeat', 'Poultry Meat']);
const REGION_OF = Object.fromEntries(Object.entries(REGIONS).flatMap(([id, r]) => r.countries.map(c => [c, r.label])));

export function initCountryProfileView() {
    _root = ensureCountryPanel();
    if (!_root) return;
    State.subscribe('activeView', updateCountryProfileView);
    State.subscribe('selectedCountries', updateCountryProfileView);
    State.subscribe('currentYear', updateCountryProfileView);
    State.subscribe('geoLevel', updateCountryProfileView);
    window.addEventListener('resize', () => {
        if (State.get('activeView') !== 'country') return;
        clearTimeout(_resizeTimer);
        _resizeTimer = setTimeout(updateCountryProfileView, 180);
    });
}

function ensureCountryPanel() {
    let root = document.getElementById('country-panel-container');
    if (root) return root;
    const panel = document.createElement('div');
    panel.className = 'viz-panel';
    panel.id = 'panel-country';
    panel.innerHTML = '<div class="country-panel-container" id="country-panel-container"></div>';
    const aboutPanel = document.getElementById('panel-about');
    const container = document.querySelector('.viz-container');
    if (aboutPanel?.parentNode) aboutPanel.parentNode.insertBefore(panel, aboutPanel);
    else if (container) container.appendChild(panel);
    return document.getElementById('country-panel-container');
}

/* -----------------------------------------------
   Utilidades
   ----------------------------------------------- */
function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
const isNum = v => v != null && Number.isFinite(Number(v));

/* Valor del año pedido o, si falta, del año con dato más cercano antes (o después si no hay antes). */
function at(years, arr, year) {
    if (!Array.isArray(arr) || !years?.length) return null;
    let best = null;
    for (let i = 0; i < years.length; i++) {
        if (!isNum(arr[i])) continue;
        if (years[i] <= year) best = i;
        else if (best == null) { best = i; break; }
        else break;
    }
    return best == null ? null : { year: years[best], value: Number(arr[best]), i: best };
}

function points(years, arr) {
    if (!Array.isArray(arr)) return [];
    return years.map((y, i) => ({ year: y, value: arr[i] })).filter(p => isNum(p.value)).map(p => ({ year: p.year, value: Number(p.value) }));
}

function estBadge(est) {
    if (!isNum(est)) return '';
    const v = Math.round(Number(est));
    if (v <= 0) return `<span class="cp-est cp-est--src" title="${t('Cifra de fuente (parte estimada 0 %)')}">${t('de fuente')}</span>`;
    if (v >= 100) return `<span class="cp-est cp-est--est" title="${t('Cifra estimada por la base (100 %)')}">${t('estimada')}</span>`;
    return `<span class="cp-est cp-est--mix" title="${t('Parte estimada de la cifra, según la base')}">${t('{v} % estimada', { v })}</span>`;
}

/* 'cabezas' y 'colmenas' son texto español que se pinta; el resto (t, ha, km²) es igual en los dos idiomas */
function unitLabel(u) { return (u === 'cabezas' || u === 'colmenas') ? t(u) : u; }

function num(v, unit) {
    if (!isNum(v)) return '—';
    const n = Number(v);
    const s = unit === 't/ha' ? n.toLocaleString(LOCALE, { maximumFractionDigits: n < 10 ? 2 : 1 }) : fmt(n);
    return unit ? `${s} ${unitLabel(unit)}` : s;
}

/* Serie pequeña en SVG (escala propia). Marca el año del informe. */
function spark(pts, year, color = '#8c3a1d', h = 46) {
    if (!pts || pts.length < 2) return `<div class="cp-spark cp-spark--vacia">${t('serie corta')}</div>`;
    const W = 220, H = h, P = 3;
    const x0 = pts[0].year, x1 = pts[pts.length - 1].year;
    const vs = pts.map(p => p.value);
    const lo = Math.min(0, ...vs), hi = Math.max(...vs) || 1;
    const X = y => P + ((y - x0) / Math.max(1, x1 - x0)) * (W - 2 * P);
    const Y = v => H - P - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 2 * P);
    // hueco de mas de dos años: la linea se corta
    let d = '';
    pts.forEach((p, k) => {
        const gap = k > 0 && p.year - pts[k - 1].year > 2;
        d += `${k === 0 || gap ? 'M' : 'L'}${X(p.year).toFixed(1)},${Y(p.value).toFixed(1)}`;
    });
    const cur = at(pts.map(p => p.year), vs, year);
    const dot = cur ? `<circle cx="${X(cur.year).toFixed(1)}" cy="${Y(cur.value).toFixed(1)}" r="3" fill="${color}" stroke="#fffaf1" stroke-width="1.5"/>` : '';
    const area = `${d}L${X(x1).toFixed(1)},${H - P}L${X(x0).toFixed(1)},${H - P}Z`;
    return `<svg class="cp-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${area}" fill="${color}" opacity=".10"/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>${dot}</svg>
        <div class="cp-spark__ej"><span>${x0}</span><span>${x1}</span></div>`;
}

/* -----------------------------------------------
   Entrada
   ----------------------------------------------- */
export async function updateCountryProfileView() {
    if (!_root || State.get('activeView') !== 'country') return;
    const token = ++_token;
    if (!_root.innerHTML) _root.innerHTML = `<div class="cp-cargando">${t('Leyendo los datos del país…')}</div>`;
    try {
        const [agri, live, trade, land] = await Promise.all([
            DataLoader.loadCategory('agriculture'),
            DataLoader.loadCategory('livestock'),
            DataLoader.loadCategory('trade'),
            DataLoader.loadCategory('landuse'),
        ]);
        if (token !== _token) return;
        if (!agri?.countries) throw new Error('sin datos de cultivos');
        const iso = (State.get('selectedCountries') || []).find(c => agri.countries?.[c]);
        const year = State.get('currentYear');
        if (!iso) { renderSelector(agri, year); return; }
        _ctx = { iso, year, agri, live, trade, land };
        renderReport(_ctx);
    } catch (err) {
        console.warn('[country-profile]', err);
        _root.innerHTML = `<div class="cp-cargando">${t('No se pudo cargar el perfil de país.')}</div>`;
    }
}

function selectCountry(iso) {
    if (!iso) return;
    if (State.get('geoLevel') !== 'country') State.set('geoLevel', 'country');
    State.setCountries([iso]);
    document.getElementById('panel-country')?.scrollTo?.({ top: 0 });
}

/* -----------------------------------------------
   Pantalla de selección: mapa grande + rejilla de países con su cifra clave
   ----------------------------------------------- */
function renderSelector(agri, year) {
    const years = agri.years || [];
    const list = Object.entries(agri.countries).map(([iso, e]) => {
        const area = at(years, e.totals?.area, year);
        return { iso, name: e.name || COUNTRIES[iso]?.name || iso, region: REGION_OF[iso] || '', area, pts: points(years, e.totals?.area) };
    }).sort((a, b) => (b.area?.value || 0) - (a.area?.value || 0));
    const max = Math.max(...list.map(c => c.area?.value || 0)) || 1;
    _root.innerHTML = `
    <div class="cp-sel">
        <header class="cp-sel__cab">
            <div>
                <p class="cp-k">${t('Perfil de país')}</p>
                <h1 class="cp-sel__t">${t('Elige un país')}</h1>
                <p class="cp-sel__l">${t('Un informe por país, de arriba abajo: sus cifras clave, cada cultivo, el ganado por especie, los usos del suelo, el comercio agrario con sus socios y qué parte de cada serie es de fuente o estimada.')}</p>
            </div>
            <label class="cp-buscar"><span class="cp-k">${t('Buscar')}</span><input type="search" id="cp-buscar" placeholder="${t('Brasil, México, Perú…')}" autocomplete="off"></label>
        </header>
        <div class="cp-sel__cuerpo">
            <div class="cp-sel__mapa" id="cp-sel-mapa" aria-label="${t('Mapa: pulsa un país')}"></div>
            <div class="cp-sel__rej" id="cp-sel-rej">
                <p class="cp-sel__nota">${t('Superficie cultivada (suma de los cultivos de la base) en {year} o el año con dato más cercano.', { year })}</p>
                ${list.map(c => `
                <button type="button" class="cp-pais" data-iso="${c.iso}" data-nombre="${esc(c.name.toLowerCase())}">
                    <span class="cp-pais__n">${esc(c.name)}</span>
                    <span class="cp-pais__r">${esc(c.region)}</span>
                    <span class="cp-pais__v">${num(c.area?.value, 'ha')}${c.area && c.area.year !== year ? ` <small>${c.area.year}</small>` : ''}</span>
                    <span class="cp-pais__b"><i style="width:${((c.area?.value || 0) / max) * 100}%"></i></span>
                </button>`).join('')}
            </div>
        </div>
    </div>`;
    _root.querySelectorAll('.cp-pais').forEach(b => {
        b.addEventListener('click', () => selectCountry(b.dataset.iso));
        b.addEventListener('mouseenter', () => d3.select('#cp-sel-mapa').selectAll('path').classed('is-hover', d => d.properties?.iso3 === b.dataset.iso));
        b.addEventListener('mouseleave', () => d3.select('#cp-sel-mapa').selectAll('path').classed('is-hover', false));
    });
    const input = document.getElementById('cp-buscar');
    input?.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        _root.querySelectorAll('.cp-pais').forEach(b => {
            const n = b.dataset.nombre.normalize('NFD').replace(/[̀-ͯ]/g, '');
            b.hidden = !!q && !n.includes(q);
        });
    });
    input?.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const first = [..._root.querySelectorAll('.cp-pais')].find(b => !b.hidden);
        if (first) selectCountry(first.dataset.iso);
    });
    const byIso = new Map(list.map(c => [c.iso, c]));
    requestAnimationFrame(() => drawMap('cp-sel-mapa', null, iso => byIso.get(iso)?.area?.value, max));
}

/* Mapa de America Latina; con valores, coloreado por la cifra clave (escala ocre). */
function drawMap(id, selected, valueOf = null, max = 1) {
    const el = document.getElementById(id);
    const geo = DataLoader.getGeo();
    if (!el || !geo?.features?.length || typeof d3 === 'undefined') return;
    const r = el.getBoundingClientRect();
    const W = Math.max(200, Math.round(r.width || 400)), H = Math.max(200, Math.round(r.height || 400));
    const proj = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], geo);
    const path = d3.geoPath(proj);
    const color = d3.scaleSqrt().domain([0, max]).range([0, 1]);
    const ramp = d3.interpolateRgbBasis(SEQ_COLORS.slice(1));
    const svg = d3.select(el).html('').append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img');
    svg.append('g').selectAll('path').data(geo.features).join('path')
        .attr('d', path)
        .attr('class', d => 'cp-map__p' + (d.properties?.iso3 === selected ? ' is-sel' : ''))
        .attr('fill', d => {
            const iso = d.properties?.iso3;
            if (selected) return iso === selected ? '#d39a2c' : '#e3d5bc';
            const v = valueOf ? valueOf(iso) : null;
            return isNum(v) ? ramp(color(v)) : '#e8dfcf';
        })
        .on('click', (e, d) => { if (!selected || d.properties?.iso3 !== selected) selectCountry(d.properties?.iso3); })
        .on('mousemove', (e, d) => {
            const iso = d.properties?.iso3;
            const v = valueOf ? valueOf(iso) : null;
            showTooltip(e, { title: COUNTRIES[iso]?.name || d.properties?.name || iso, value: isNum(v) ? t('{v} cultivadas', { v: num(v, 'ha') }) : '', sub: iso === selected ? t('País del informe') : t('Clic para ver su informe') });
        })
        .on('mouseleave', () => hideTooltip());
}

/* -----------------------------------------------
   Informe
   ----------------------------------------------- */
/* Base del comercio directo: con `bases` en los datos, la activa (producto / equivalente primario); sin ellas, el
   equivalente primario de siempre. */
function _directoBase() {
    const id = DataLoader.getTradeBase();
    if (!id) return { unit: t('t en equivalente primario'), short: t('equivalente primario') };
    return {
        unit: DataLoader.getTradeBaseLabel() || t('t en equivalente primario'),
        short: id === 'primario' ? t('equivalente primario') : t('producto tal como se comercia'),
    };
}

function renderReport(ctx) {
    const { iso, year, agri, live, trade, land } = ctx;
    const A = agri.countries[iso], L = live?.countries?.[iso], T = trade?.countries?.[iso], U = land?.countries?.[iso];
    const name = A.name || COUNTRIES[iso]?.name || iso;
    const ay = agri.years, ly = live?.years || [], ty = trade?.years || [], uy = land?.years || [];

    // Indicadores clave
    const cattle = L?.bySpecies?.Cattle;
    const kpis = [
        { k: t('Superficie cultivada'), u: 'ha', hit: at(ay, A.totals?.area, year), est: A.totals?.area_est, s: t('suma de los cultivos de la base'), pts: points(ay, A.totals?.area) },
        { k: t('Producción de cultivos'), u: 't', hit: at(ay, A.totals?.production, year), est: A.totals?.production_est, s: t('toneladas de todos los cultivos'), pts: points(ay, A.totals?.production) },
        { k: t('Bovinos'), u: t('cabezas'), hit: at(ly, cattle?.heads, year), est: cattle?.heads_est, s: t('cabezas de ganado vacuno'), pts: points(ly, cattle?.heads) },
        { k: t('Tierra de cultivo'), u: 'km²', hit: at(uy, U?.totals?.cropland, year), est: U?.totals?.cropland_est, s: t('del uso del suelo'), pts: points(uy, U?.totals?.cropland) },
        { k: t('Exportaciones agrarias'), u: 't', hit: at(ty, T?.totals?.exports, year), est: T?.totals?.exports_est, s: _directoBase().short, pts: points(ty, T?.totals?.exports) },
        { k: t('Importaciones agrarias'), u: 't', hit: at(ty, T?.totals?.imports, year), est: T?.totals?.imports_est, s: _directoBase().short, pts: points(ty, T?.totals?.imports) },
    ];
    const kpiHtml = kpis.map((x, i) => {
        const e = x.hit && Array.isArray(x.est) ? x.est[x.hit.i] : null;
        return `<div class="cp-kpi${i === 0 ? ' cp-kpi--uno' : ''}">
            <span class="cp-kpi__k">${esc(x.k)}</span>
            <span class="cp-kpi__n">${x.hit ? esc(fmt(x.hit.value)) : '—'}<small>${esc(x.u)}</small></span>
            <span class="cp-kpi__s">${esc(x.s)}${x.hit && x.hit.year !== year ? ` · <b>${x.hit.year}</b>` : ''} ${estBadge(e)}</span>
            ${spark(x.pts, year, i === 0 ? '#20150d' : '#f0b23d', 34)}
        </div>`;
    }).join('');

    const sections = [
        { id: 'cultivos', t: t('Cultivos, producto a producto'), html: cropsSection(A, ay, year) },
        { id: 'ganado', t: t('Ganado por especie'), html: livestockSection(L, ly, year) },
        { id: 'suelo', t: t('Usos del suelo'), html: landuseSection(U, uy, year) },
        { id: 'comercio', t: t('Comercio agrario'), html: tradeSection(T, ty, year, iso) },
        { id: 'calidad', t: t('Calidad del dato'), html: qualitySection({ A, ay, L, ly, U, uy, T, ty }, year) },
    ];

    _root.innerHTML = `
    <article class="cp-inf">
        <header class="cp-hero">
            <div class="cp-hero__txt">
                <p class="cp-k">${t('Perfil de país')} · ${esc(REGION_OF[iso] || t('América Latina'))}</p>
                <h1 class="cp-hero__t">${esc(name)}</h1>
                <p class="cp-hero__l">${t('Informe de {year} (o del año con dato más cercano, que se dice). Cambia el año con la línea del tiempo de abajo.', { year })}</p>
                <div class="cp-hero__acc">
                    <label class="cp-buscar cp-buscar--mini"><input type="search" id="cp-cambiar" placeholder="${t('Otro país…')}" list="cp-paises" autocomplete="off"></label>
                    <datalist id="cp-paises">${Object.entries(agri.countries).map(([c, e]) => `<option value="${esc(e.name || c)}"></option>`).join('')}</datalist>
                    <button type="button" class="cp-btn" id="cp-volver">${t('Todos los países')}</button>
                    <button type="button" class="cp-btn cp-btn--osc" data-goto="wiki">${esc(t('Metodología de {name} →', { name }))}</button>
                </div>
                <nav class="cp-indice">${sections.map((s, k) => `<a href="#cp-${s.id}"><b>${String(k + 1).padStart(2, '0')}</b>${esc(s.t)}</a>`).join('')}<a href="#cp-metodo"><b>06</b>${t('Metodología')}</a></nav>
            </div>
            <div class="cp-hero__mapa" id="cp-mapa"></div>
        </header>
        <section class="cp-kpis" aria-label="${t('Indicadores clave')}">${kpiHtml}</section>
        ${sections.map((s, k) => `
        <section class="cp-sec" id="cp-${s.id}">
            <header class="cp-sec__h"><span class="cp-num">${String(k + 1).padStart(2, '0')}</span><h2>${esc(s.t)}</h2></header>
            ${s.html}
        </section>`).join('')}
        <section class="cp-sec cp-sec--fin" id="cp-metodo">
            <header class="cp-sec__h"><span class="cp-num">06</span><h2>${t('De dónde salen estas cifras')}</h2></header>
            <button type="button" class="cp-metodo" data-goto="wiki">
                <span class="cp-k">${t('Metodología')} · ${esc(name)}</span>
                <span class="cp-metodo__t">${esc(t('Fuentes, deduplicación y relleno de huecos de {name}', { name }))}</span>
                <span class="cp-metodo__p">${t('Qué anuario o censo da cada tramo, qué se descartó y cómo se rellenó cada hueco, con ejemplos de dónde sale cada cifra.')}</span>
                <span class="cp-metodo__a">${t('Abrir su ficha de metodología →')}</span>
            </button>
            <p class="cp-pie">${t('Todas las cifras son las de la base agraria de América Latina tal como las carga el visor (data/). Las partes son parte / total del mismo año, calculadas por el visor. Un hueco es hueco, nunca cero.')}</p>
        </section>
    </article>`;

    wireReport(ctx, name);
    requestAnimationFrame(() => {
        drawMap('cp-mapa', iso);
        drawTradeChart(T, ty, year);
        loadPartners(iso, year);
    });
}

function wireReport(ctx, name) {
    _root.querySelectorAll('[data-goto="wiki"]').forEach(b => b.addEventListener('click', () => State.set('activeView', 'wiki')));
    document.getElementById('cp-volver')?.addEventListener('click', () => State.clearCountries());
    const input = document.getElementById('cp-cambiar');
    input?.addEventListener('change', () => {
        const q = input.value.trim().toLowerCase();
        const hit = Object.entries(ctx.agri.countries).find(([c, e]) => (e.name || c).toLowerCase() === q);
        if (hit) selectCountry(hit[0]);
    });
    _root.querySelectorAll('.cp-indice a').forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    _root.querySelectorAll('.cp-crop-pill').forEach(b => b.addEventListener('click', () => {
        if (_cropMetric === b.dataset.m) return;
        _cropMetric = b.dataset.m;
        const sec = document.getElementById('cp-cultivos');
        const keep = document.getElementById('panel-country')?.scrollTop;
        if (sec) sec.querySelector('.cp-crops').outerHTML = cropsGrid(ctx.agri.countries[ctx.iso], ctx.agri.years, ctx.year);
        _root.querySelectorAll('.cp-crop-pill').forEach(x => x.classList.toggle('on', x.dataset.m === _cropMetric));
        if (keep != null) document.getElementById('panel-country').scrollTop = keep;
    }));
}

/* 01 · Cultivos */
function cropsSection(A, years, year) {
    const n = (A.topItems || []).length;
    return `
        <div class="cp-sec__bar">
            <p class="cp-lede">${t('Los {n} cultivos mayores que la base da para el país, ordenados por la cifra elegida en {year}. <b>Cada tarjeta tiene su propia escala</b>: así la caña de azúcar, con 60-80 t/ha, no aplasta los rendimientos del resto.', { n, year })}</p>
            <div class="cp-pills" role="group" aria-label="${t('Cifra de las tarjetas')}">${CROP_METRICS.map(m => `<button type="button" class="cp-crop-pill${m.id === _cropMetric ? ' on' : ''}" data-m="${m.id}">${t(m.label)}</button>`).join('')}</div>
        </div>
        ${cropsGrid(A, years, year)}`;
}

function cropsGrid(A, years, year) {
    const m = CROP_METRICS.find(x => x.id === _cropMetric) || CROP_METRICS[0];
    const total = at(years, A.totals?.[m.id], year);
    const cards = (A.topItems || []).map(it => {
        const hit = at(years, it[m.id], year);
        return { it, hit, est: hit && Array.isArray(it[m.est]) ? it[m.est][hit.i] : null, pts: points(years, it[m.id]) };
    }).filter(c => c.pts.length).sort((a, b) => (b.hit?.value || 0) - (a.hit?.value || 0));
    if (!cards.length) return `<div class="cp-crops"><p class="cp-vacio">${t('La base no trae cultivos para este país.')}</p></div>`;
    return `<div class="cp-crops cp-grid">${cards.map((c, k) => {
        const area = at(years, c.it.area, year), prod = at(years, c.it.production, year), yl = at(years, c.it.yield, year);
        const share = m.id !== 'yield' && c.hit && total && total.year === c.hit.year && total.value > 0 ? (c.hit.value / total.value) * 100 : null;
        return `<article class="cp-card">
            <header><span class="cp-card__r">${k + 1}</span><h3 title="${esc(c.it.name)}">${esc(shortItemLabel(c.it.name))}</h3></header>
            <p class="cp-card__v">${c.hit ? num(c.hit.value, m.unit) : '—'} <span>${t('en {y}', { y: c.hit ? c.hit.year : '—' })}</span> ${estBadge(c.est)}</p>
            ${spark(c.pts, year, '#8c3a1d')}
            <p class="cp-card__pie">${m.id !== 'production' ? `${num(prod?.value, 't')} · ` : ''}${m.id !== 'area' ? `${num(area?.value, 'ha')} · ` : ''}${m.id !== 'yield' ? `${num(yl?.value, 't/ha')}` : ''}${share != null ? ` · <b>${share.toLocaleString(LOCALE, { maximumFractionDigits: share < 10 ? 1 : 0 })} %</b> ${t('del total')}` : ''}</p>
        </article>`;
    }).join('')}</div>`;
}

/* 02 · Ganado */
function livestockSection(L, years, year) {
    if (!L?.bySpecies) return `<p class="cp-vacio">${t('La base no trae ganado para este país.')}</p>`;
    const mk = (name, field, unit) => {
        const s = L.bySpecies[name];
        const hit = at(years, s?.[field], year);
        return { name, unit, hit, est: hit && Array.isArray(s?.[field + '_est']) ? s[field + '_est'][hit.i] : null, pts: points(years, s?.[field]) };
    };
    const species = Object.keys(L.bySpecies).filter(n => !ANIMAL_PRODUCTS.has(n))
        .map(n => mk(n, 'heads', n === 'Bees' ? 'colmenas' : 'cabezas')).filter(c => c.pts.length)
        .sort((a, b) => (b.hit?.value || 0) - (a.hit?.value || 0));
    const prods = Object.keys(L.bySpecies).filter(n => ANIMAL_PRODUCTS.has(n))
        .map(n => mk(n, 'animal_t', 't')).filter(c => c.pts.length)
        .sort((a, b) => (b.hit?.value || 0) - (a.hit?.value || 0));
    const card = (c, k, color) => `<article class="cp-card">
        <header><span class="cp-card__r">${k + 1}</span><h3>${esc(shortItemLabel(c.name))}</h3></header>
        <p class="cp-card__v">${c.hit ? num(c.hit.value, c.unit) : '—'} <span>${t('en {y}', { y: c.hit ? c.hit.year : '—' })}</span> ${estBadge(c.est)}</p>
        ${spark(c.pts, year, color)}
    </article>`;
    return `
        <p class="cp-lede">${t('Cabezas por especie, cada una con su escala (no se suman gallinas con vacas). Debajo, la producción animal en toneladas. La serie de ganado acaba en {y}.', { y: years[years.length - 1] })}</p>
        <div class="cp-grid">${species.map((c, k) => card(c, k, '#7d8a5c')).join('')}</div>
        ${prods.length ? `<h3 class="cp-sub">${t('Producción animal')}</h3><p class="cp-lede cp-lede--s">${t('Carne, leche y huevos en toneladas. Antes de 1961 la base la saca de las cabezas por un factor por animal.')}</p><div class="cp-grid">${prods.map((c, k) => card(c, k, '#b98a3e')).join('')}</div>` : ''}`;
}

/* 03 · Usos del suelo */
function landuseSection(U, years, year) {
    if (!U?.totals) return `<p class="cp-vacio">${t('La base no trae usos del suelo para este país.')}</p>`;
    const tot = at(years, U.totals.total_land, year);
    const parts = LANDUSE.map(u => {
        const hit = tot ? { value: U.totals[u.id]?.[tot.i], i: tot.i } : null;
        return { ...u, v: isNum(hit?.value) ? Number(hit.value) : null, est: tot ? U.totals[u.id + '_est']?.[tot.i] : null, pts: points(years, U.totals[u.id]) };
    });
    const bar = tot ? parts.filter(p => p.v != null).map(p => {
        const sh = (p.v / tot.value) * 100;
        return `<span class="cp-uso" style="flex:${p.v};background:${p.color}" title="${esc(t(p.label))}: ${num(p.v, 'km²')} (${sh.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} %)">${sh >= 7 ? `${Math.round(sh)} %` : ''}</span>`;
    }).join('') : '';
    return `
        <p class="cp-lede">${t('Reparto de la tierra en {y}: {v} en total (suma de los cinco usos, solo si están los cinco). Las partes son uso / total del mismo año.', { y: tot ? tot.year : year, v: tot ? num(tot.value, 'km²') : '—' })}</p>
        ${tot ? `<div class="cp-usos">${bar}</div>` : ''}
        <div class="cp-grid cp-grid--5">${parts.map(p => `<article class="cp-card cp-card--uso" style="--c:${p.color}">
            <header><i class="cp-dot"></i><h3>${esc(t(p.label))}</h3></header>
            <p class="cp-card__v">${num(p.v, 'km²')} ${estBadge(p.est)}</p>
            ${spark(p.pts, year, p.color)}
        </article>`).join('')}</div>`;
}

/* 04 · Comercio */
function tradeSection(T, years, year, iso) {
    if (!T?.totals) return `<p class="cp-vacio">${t('La base no trae comercio para este país.')}</p>`;
    const ex = at(years, T.totals.exports, year), im = at(years, T.totals.imports, year), bal = at(years, T.totals.balance, year);
    const list = (key, color) => {
        const items = (T.topItems?.[key] || []).map(it => {
            const hit = at(years, it.values, year);
            return { name: it.name, hit, est: hit && Array.isArray(it.values_est) ? it.values_est[hit.i] : null };
        }).filter(x => x.hit && x.hit.value > 0 && x.hit.year === (key === 'exports' ? ex : im)?.year)
            .sort((a, b) => b.hit.value - a.hit.value).slice(0, 8);
        const tot = key === 'exports' ? ex : im;
        const mx = items[0]?.hit.value || 1;
        if (!items.length) return `<p class="cp-vacio">${t('Sin productos con dato ese año.')}</p>`;
        return items.map(x => `<div class="cp-fila">
            <span class="cp-fila__n" title="${esc(x.name)}">${esc(shortItemLabel(x.name))}</span>
            <span class="cp-fila__b"><i style="width:${(x.hit.value / mx) * 100}%;background:${color}"></i></span>
            <span class="cp-fila__v">${num(x.hit.value, 't')}</span>
            <span class="cp-fila__p">${tot?.value ? `${((x.hit.value / tot.value) * 100).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} %` : ''}</span>
        </div>`).join('');
    };
    return `
        <div class="cp-com-kpis">
            <div><span class="cp-k">${t('Exportaciones')} ${ex ? ex.year : ''}</span><b>${num(ex?.value, 't')}</b>${estBadge(ex ? T.totals.exports_est?.[ex.i] : null)}</div>
            <div><span class="cp-k">${t('Importaciones')} ${im ? im.year : ''}</span><b>${num(im?.value, 't')}</b>${estBadge(im ? T.totals.imports_est?.[im.i] : null)}</div>
            <div><span class="cp-k">${t('Balanza')} ${bal ? bal.year : ''}</span><b>${num(bal?.value, 't')}</b><small>${t('exportaciones − importaciones')}</small></div>
        </div>
        <h3 class="cp-sub"><i class="cp-marca cp-marca--directo"></i>${t('Comercio directo · por país: lo que vende y compra')} <span class="cp-unidad">${_directoBase().unit}</span></h3>
        <div class="cp-chart" id="cp-trade-chart"></div>
        <div class="cp-dos">
            <div><h4 class="cp-h4">${t('Lo que más exporta en {y}', { y: ex ? ex.year : year })}</h4>${list('exports', '#c0552e')}</div>
            <div><h4 class="cp-h4">${t('Lo que más importa en {y}', { y: im ? im.year : year })}</h4>${list('imports', '#3f6e78')}</div>
        </div>
        <p class="cp-nota">${t('% = producto / total del año (cálculo del visor). La base da los 20 productos mayores de cada flujo.')}</p>
        <h3 class="cp-sub"><i class="cp-marca cp-marca--bilateral"></i>${t('Comercio bilateral · por socio: con quién comercia')} <span class="cp-unidad">${t('t de producto comerciado')}</span></h3>
        <div class="cp-dos" id="cp-socios"><p class="cp-vacio">${t('Cargando los socios…')}</p></div>
        <p class="cp-nota">${t('El bilateral va en toneladas del producto tal como se comercia; por eso no suma lo mismo que el directo. % = socio / total del año. Lo que la base no desglosa va en «Resto».')}</p>`;
}

function drawTradeChart(T, years, year) {
    const el = document.getElementById('cp-trade-chart');
    if (!el || !T?.totals || typeof d3 === 'undefined') return;
    const series = [
        { k: t('Exportaciones'), c: '#c0552e', pts: points(years, T.totals.exports) },
        { k: t('Importaciones'), c: '#3f6e78', pts: points(years, T.totals.imports) },
    ].filter(s => s.pts.length > 1);
    if (!series.length) { el.innerHTML = `<p class="cp-vacio">${t('Sin serie de comercio.')}</p>`; return; }
    const W = Math.max(320, el.clientWidth || 800), H = 230, m = { t: 14, r: 110, b: 26, l: 56 };
    const all = series.flatMap(s => s.pts);
    const x = d3.scaleLinear().domain(d3.extent(all, d => d.year)).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(all, d => d.value) * 1.06 || 1]).range([H - m.b, m.t]).nice();
    const svg = d3.select(el).html('').append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'cp-chart__svg');
    svg.append('g').attr('class', 'cp-ax').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(8).tickFormat(d3.format('d')).tickSizeOuter(0));
    svg.append('g').attr('class', 'cp-ax').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(v => fmt(v)).tickSize(-(W - m.l - m.r)));
    const line = d3.line().defined((d, i, a) => true).x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveMonotoneX);
    series.forEach(s => {
        // cortes en huecos de mas de dos años
        const segs = [[]];
        s.pts.forEach((p, i) => { if (i && p.year - s.pts[i - 1].year > 2) segs.push([]); segs[segs.length - 1].push(p); });
        segs.forEach(seg => svg.append('path').datum(seg).attr('fill', 'none').attr('stroke', s.c).attr('stroke-width', 2.2).attr('d', line));
        const last = s.pts[s.pts.length - 1];
        svg.append('text').attr('x', x(last.year) + 8).attr('y', y(last.value)).attr('dy', '.35em').attr('class', 'cp-chart__lab').attr('fill', s.c).text(s.k);
    });
    if (year >= x.domain()[0] && year <= x.domain()[1]) {
        svg.append('line').attr('x1', x(year)).attr('x2', x(year)).attr('y1', m.t).attr('y2', H - m.b).attr('stroke', '#1e1812').attr('stroke-dasharray', '3 3').attr('opacity', .4);
    }
    const hov = svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent');
    hov.on('mousemove', e => {
        const [mx] = d3.pointer(e);
        const yr = Math.round(x.invert(mx));
        const rows = series.map(s => { const h = at(s.pts.map(p => p.year), s.pts.map(p => p.value), yr); return h && h.year === yr ? `${s.k}: <b>${num(h.value, 't')}</b>` : `${s.k}: ${t('sin dato')}`; });
        showTooltip(e, { title: String(yr), value: rows.join('<br>'), sub: _directoBase().unit });
    }).on('mouseleave', () => hideTooltip());
}

async function loadPartners(iso, year) {
    const host = document.getElementById('cp-socios');
    if (!host) return;
    try {
        if (!DataLoader.isBilateralLoaded?.()) await DataLoader.loadBilateral?.();
    } catch (e) { /* se dice abajo */ }
    if (!document.body.contains(host) || _ctx?.iso !== iso) return;
    const years = DataLoader.getBilateralYears?.() || [];
    if (!years.length) { host.innerHTML = `<p class="cp-vacio">${t('No se pudo cargar el comercio bilateral.')}</p>`; return; }
    const block = (element, color, label) => {
        const partners = DataLoader.getBilateralPartners(iso, element, 'country') || {};
        const total = DataLoader.getBilateralTotal(iso, element, 'country') || [];
        const tHit = at(years, total, year);
        if (!tHit) return `<div><h4 class="cp-h4">${label}</h4><p class="cp-vacio">${t('Sin socios con dato.')}</p></div>`;
        const rows = Object.entries(partners).map(([p, s]) => ({ p, v: s?.[tHit.i] })).filter(r => isNum(r.v) && r.v > 0);
        const rest = rows.find(r => r.p === 'Resto');
        const top = rows.filter(r => r.p !== 'Resto').sort((a, b) => b.v - a.v).slice(0, 8);
        const mx = top[0]?.v || 1;
        const fila = (r, isRest) => `<div class="cp-fila${isRest ? ' cp-fila--resto' : ''}">
            <span class="cp-fila__n">${isRest ? t('Resto (sin desglose)') : esc(partnerLabel(r.p))}</span>
            <span class="cp-fila__b">${isRest ? '' : `<i style="width:${(r.v / mx) * 100}%;background:${color}"></i>`}</span>
            <span class="cp-fila__v">${num(r.v, 't')}</span>
            <span class="cp-fila__p">${((r.v / tHit.value) * 100).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} %</span>
        </div>`;
        return `<div><h4 class="cp-h4">${t('{label} en {y} · {v}', { label, y: tHit.year, v: num(tHit.value, 't') })}</h4>${top.map(r => fila(r)).join('')}${rest ? fila(rest, true) : ''}</div>`;
    };
    host.innerHTML = block('export', '#c0552e', t('Destinos de sus exportaciones')) + block('import', '#3f6e78', t('Orígenes de sus importaciones'));
}

/* 05 · Calidad del dato: tira por serie y año, coloreada por la parte estimada (<campo>_est de la base) */
function qualitySection({ A, ay, L, ly, U, uy, T, ty }, year) {
    const rows = [
        { k: t('Cultivos · producción'), y: ay, v: A?.totals?.production, e: A?.totals?.production_est },
        { k: t('Cultivos · superficie'), y: ay, v: A?.totals?.area, e: A?.totals?.area_est },
        { k: t('Ganado · cabezas'), y: ly, v: L?.totals?.heads, e: L?.totals?.heads_est },
        { k: t('Ganado · producción animal'), y: ly, v: L?.totals?.animal_t, e: L?.totals?.animal_t_est },
        { k: t('Usos del suelo · total'), y: uy, v: U?.totals?.total_land, e: U?.totals?.total_land_est },
        { k: t('Comercio · exportaciones'), y: ty, v: T?.totals?.exports, e: T?.totals?.exports_est },
        { k: t('Comercio · importaciones'), y: ty, v: T?.totals?.imports, e: T?.totals?.imports_est },
    ];
    const y0 = Math.min(...rows.map(r => r.y?.[0] ?? 9999)), y1 = Math.max(...rows.map(r => r.y?.[r.y.length - 1] ?? 0));
    const span = Math.max(1, y1 - y0 + 1);
    const cls = e => (!isNum(e) ? 'q-na' : e <= 0 ? 'q-src' : e >= 100 ? 'q-est' : 'q-mix');
    const strip = r => {
        if (!Array.isArray(r.v)) return `<span class="cp-q__tira cp-q__tira--vacia">${t('sin serie')}</span>`;
        let cells = '';
        let nSrc = 0, nAll = 0;
        r.y.forEach((yr, i) => {
            if (!isNum(r.v[i])) return;
            const e = r.e?.[i];
            nAll++; if (isNum(e) && e <= 0) nSrc++;
            cells += `<i class="${cls(e)}" style="left:${((yr - y0) / span) * 100}%;width:${100 / span}%" title="${yr}: ${isNum(e) ? t('{v} % estimada', { v: Math.round(e) }) : t('sin marca')}"></i>`;
        });
        const cur = at(r.y, r.v, year);
        const eNow = cur ? r.e?.[cur.i] : null;
        return `<span class="cp-q__tira">${cells}<b class="cp-q__ano" style="left:${((year - y0) / span) * 100}%"></b></span>
            <span class="cp-q__res">${nAll ? `${Math.round((nSrc / nAll) * 100)} %` : '—'}<small>${t('años de fuente')}</small></span>
            <span class="cp-q__hoy">${cur ? `${cur.year}: ${estBadge(eNow) || t('sin marca')}` : '—'}</span>`;
    };
    return `
        <p class="cp-lede">${t('Cada fila es una serie del país y cada marca, un año con cifra. El color dice qué parte de la cifra es estimada por la base (campo <code>_est</code>): ')}<span class="cp-q__ley"><i class="q-src"></i>${t('de fuente')}</span><span class="cp-q__ley"><i class="q-mix"></i>${t('en parte estimada')}</span><span class="cp-q__ley"><i class="q-est"></i>${t('estimada')}</span>${t('. Un año sin marca no tiene cifra.')}</p>
        <div class="cp-q">
            <div class="cp-q__eje"><span></span><span class="cp-q__ejes"><span>${y0}</span><span>${Math.round((y0 + y1) / 2)}</span><span>${y1}</span></span><span></span><span></span></div>
            ${rows.map(r => `<div class="cp-q__f"><span class="cp-q__k">${esc(r.k)}</span>${strip(r)}</div>`).join('')}
        </div>`;
}
