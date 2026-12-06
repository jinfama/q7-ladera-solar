/* bilateral-view.js - Mapa mundial de flujos bilaterales (v2, 1-dic-2026)

   Juan (1-dic-2026): «en el comercio bilateral el mapa es un poco cutre». Rehecho con la paleta de DISENO.md:
   - socios coloreados por toneladas del año (clases en escala logaritmica, declarada en la leyenda);
   - un arco por socio con grosor proporcional a las toneladas (raiz cuadrada: el area del trazo sigue al valor) y
     un hilo animado que marca el sentido (exportacion: del territorio al socio; importacion: al reves);
   - rotulos en espanol que no se pisan, leyenda clara, lista lateral con la parte de cada socio y puntero con los
     productos de ese año.
   Nada inventado: todo sale de data/bilateral.json. Los porcentajes son socio / total del mismo año (division del
   visor, declarada). Los socios que la base no desglosa van en «Resto» y se dicen como tal; el resto del mundo sale
   en gris liso, que no es cero sino «sin desglose». */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { COUNTRIES, REGIONS, CAT_COLORS, fmt, partnerLabel, shortItemLabel } from '../utils.js?v=20260908b';
import { showTooltip, hideTooltip } from '../components/tooltip.js?v=20260908b';
import { t, tt, LOCALE } from '../i18n.js';

/* -----------------------------------------------
   Module state
   ----------------------------------------------- */
let _svg, _g, _gSphere, _gWorld, _gArcs, _gNodes, _gLabels;
let _projection, _path;
let _worldTopo = null;
let _worldGeo  = null;
let _landFeatures = null;
let _fittedToLand = false;
let _loadPromise = null;
let _width = 0, _height = 0;
let _zoom;
let _ro;
let _topN = 5;  // 5 o 10 (la base publica hasta 10 socios por territorio, flujo y producto)

/* Forma de la vista (Juan, 3-dic-2026: «no me gusta coropletas en mapa, mejor burbujas por defecto… burbujas, otro,
   coropletas»; y luego: «por defecto burbujas, segundo otra cosa chula y moderna, no picos, y luego coropletas»):
   - burbujas (por defecto, siempre al abrir): círculo de área proporcional a las toneladas en cada socio;
   - cintas: diagrama de cintas (Sankey) de los productos del año a sus socios, grosor = toneladas;
   - coropletas: países coloreados por clases, con arcos (la de antes).
   La elección no se recuerda entre visitas: al abrir, burbujas. («flujos», los arcos solos, se quitó: «no picos».) */
const MODOS = ['burbujas', 'cintas', 'coropletas'];
const MODO_ETQ = { burbujas: 'Burbujas', cintas: 'Cintas', coropletas: 'Coropletas' };
let _modo = 'burbujas';

/* Paleta (docs/v2/DISENO.md): exportaciones en ocre/terracota, importaciones en cielo. */
const FLOW = {
    export: { arc: '#c0552e', steps: ['#ebcf95', '#dcaa57', '#c67c2b', '#9a4e1c', '#5c2810'], label: t('Exportaciones'), dest: t('Destinos'), who: t('Exportador') },
    import: { arc: '#3f6e78', steps: ['#cfdfe0', '#a9c4c6', '#6f98a0', '#3f6e78', '#24525c'], label: t('Importaciones'), dest: t('Orígenes'), who: t('Importador') },
};
const LAND = '#e6ded0';         // resto del mundo: sin desglose (va en «Resto»), no cero
const LAND_LATAM = '#d8cbb3';   // otros paises de America Latina
const BORDER = '#f7f1e6';
const SOURCE_FILL = '#d39a2c';  // territorio elegido (ocre)
const SOURCE_STROKE = '#8c3a1d';

/* Nombre del socio en la base (FAO) -> nombre en world-110m. Solo para situarlo en el mapa. */
const PARTNER_TO_GEO = {
    'China, mainland':                          'China',
    'China, Taiwan Province of':                'Taiwan',
    'Netherlands (Kingdom of the)':             'Netherlands',
    'Russian Federation':                       'Russia',
    'USSR':                                     'Russia',
    'United Kingdom of Great Britain and Northern Ireland': 'United Kingdom',
    'Bolivia (Plurinational State of)':         'Bolivia',
    'Venezuela (Bolivarian Republic of)':       'Venezuela',
    'Iran (Islamic Republic of)':               'Iran',
    'Republic of Korea':                        'South Korea',
    "Democratic People's Republic of Korea":    'North Korea',
    'Dominican Republic':                       'Dominican Rep.',
    'Türkiye':                                  'Turkey',
    'Viet Nam':                                 'Vietnam',
    'Belgium-Luxembourg':                       'Belgium',
    'Czechoslovakia':                           'Czechia',
    'Yugoslav SFR':                             'Serbia',
    'Serbia and Montenegro':                    'Serbia',
    'Syrian Arab Republic':                     'Syria',
};

/* Socios sin poligono en world-110m (islas y ciudades-estado): se situan con un punto [lon, lat]. */
const PARTNER_POINTS = {
    'Antigua and Barbuda': [-61.8, 17.1], 'Barbados': [-59.55, 13.17], 'China, Hong Kong SAR': [114.17, 22.3],
    'China, Macao SAR': [113.55, 22.19], 'Dominica': [-61.37, 15.41], 'Grenada': [-61.68, 12.12],
    'Guadeloupe': [-61.55, 16.25], 'Martinique': [-61.02, 14.64], 'Mauritius': [57.55, -20.3], 'Malta': [14.45, 35.9],
    'Monaco': [7.42, 43.74], 'Saint Kitts and Nevis': [-62.75, 17.3], 'Saint Lucia': [-60.98, 13.9],
    'Samoa': [-172.1, -13.76], 'Sao Tome and Principe': [6.6, 0.3], 'Singapore': [103.82, 1.35],
};

/* ISO3 -> nombre en world-110m para America Latina */
const ISO3_TO_GEO = {
    ARG: 'Argentina', BOL: 'Bolivia', BRA: 'Brazil', CHL: 'Chile',
    COL: 'Colombia', CRI: 'Costa Rica', CUB: 'Cuba', DOM: 'Dominican Rep.',
    ECU: 'Ecuador', SLV: 'El Salvador', GTM: 'Guatemala', HTI: 'Haiti',
    HND: 'Honduras', MEX: 'Mexico', NIC: 'Nicaragua', PAN: 'Panama',
    PRY: 'Paraguay', PER: 'Peru', PRI: 'Puerto Rico', URY: 'Uruguay',
    VEN: 'Venezuela',
};
const GEO_TO_ISO3 = Object.fromEntries(Object.entries(ISO3_TO_GEO).map(([k, v]) => [v, k]));
const LATAM_ISO3 = new Set(Object.keys(COUNTRIES));
const LATAM_GEO = new Set(Object.values(ISO3_TO_GEO));

/* -----------------------------------------------
   World TopoJSON loading
   ----------------------------------------------- */
async function _loadWorld() {
    if (_worldTopo) return;
    if (_loadPromise) return _loadPromise;
    _loadPromise = (async () => {
        try {
            const resp = await fetch('data/world-110m.json?v=20260908b');
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            _worldTopo = await resp.json();
            _worldGeo = topojson.feature(_worldTopo, _worldTopo.objects.countries);
            _landFeatures = _worldGeo.features.filter(f => !['Antarctica', 'Fr. S. Antarctic Lands'].includes(f.properties.name));
        } catch (err) {
            console.error('[BILATERAL] Failed to load world topo:', err);
            _loadPromise = null;
        }
    })();
    return _loadPromise;
}

/* -----------------------------------------------
   Helpers
   ----------------------------------------------- */
function _featureByGeoName(name) {
    return _worldGeo?.features.find(f => f.properties.name === name) || null;
}

function _partnerGeoName(partnerName) {
    return PARTNER_TO_GEO[partnerName] || partnerName;
}

/* Centro del poligono mayor (Francia sin la Guayana, EE. UU. sin Alaska...), para que el arco caiga en el pais. */
function _mainCentroid(feature) {
    const geom = feature?.geometry;
    if (!geom) return null;
    if (geom.type !== 'MultiPolygon') return d3.geoCentroid(feature);
    let best = null, bestArea = -1;
    geom.coordinates.forEach(coords => {
        const poly = { type: 'Polygon', coordinates: coords };
        const a = d3.geoArea(poly);
        if (a > bestArea) { bestArea = a; best = poly; }
    });
    return d3.geoCentroid(best);
}

/** Punto [lon, lat] de un socio: centro de su poligono o su punto si es una isla pequena. null si no se puede situar. */
function _partnerLonLat(partnerName) {
    const f = _featureByGeoName(_partnerGeoName(partnerName));
    if (f) return _mainCentroid(f);
    return PARTNER_POINTS[partnerName] || null;
}

function _getHighlightedISO3s(code, geo) {
    if (geo === 'country' && LATAM_ISO3.has(code)) return new Set([code]);
    if (geo === 'region' && code === 'latin_america') return new Set(Object.keys(COUNTRIES));
    if (geo === 'region' && REGIONS[code]) return new Set(REGIONS[code].countries);
    return new Set();
}

function _getEntityName(code, geo) {
    if (geo === 'country') return COUNTRIES[code]?.name || code;
    if (code === 'latin_america') return t('América Latina');
    if (REGIONS[code]) return REGIONS[code].label;
    return code;
}

function _getElement() {
    return State.get('activeIndicator') === 'bilateral_imports' ? 'import' : 'export';
}

function _getSelectedCodeAndGeo() {
    const selected = State.get('selectedCountries');
    const geoLevel = State.get('geoLevel');
    if (geoLevel === 'region' && selected.length > 0) {
        return { code: selected[0], geo: 'region' };
    } else if (selected.length > 0 && LATAM_ISO3.has(selected[0])) {
        return { code: selected[0], geo: 'country' };
    }
    return { code: 'latin_america', geo: 'region' };
}

function _esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function _fmtT(v) { return `${fmt(v)} t`; }

function _fmtPct(p) {
    if (!Number.isFinite(p)) return '';
    if (p < 0.1) return tt('<0,1 %', '<0.1 %');
    return `${p.toLocaleString(LOCALE, { maximumFractionDigits: p < 10 ? 1 : 0 })} %`;
}

/* Limites de clase «bonitos» (dos cifras significativas). */
function _nice2(v) {
    if (!(v > 0)) return v;
    const e = Math.floor(Math.log10(v)) - 1;
    const f = 10 ** e;
    return Math.round(v / f) * f;
}

/* Cinco clases. Si los socios abarcan mas de media decada, cortes en escala logaritmica; si no, lineales. */
function _classScale(values, steps) {
    const vMin = d3.min(values), vMax = d3.max(values);
    if (!(vMin > 0) || vMin === vMax) {
        return { scale: () => steps[steps.length - 2], breaks: [], log: false, min: vMin, max: vMax };
    }
    const log = Math.log10(vMax) - Math.log10(vMin) > 0.7;
    const n = steps.length;
    const breaks = [];
    for (let i = 1; i < n; i++) {
        const t = i / n;
        const v = log ? 10 ** (Math.log10(vMin) + t * (Math.log10(vMax) - Math.log10(vMin))) : vMin + t * (vMax - vMin);
        breaks.push(_nice2(v));
    }
    const uniq = [...new Set(breaks)].sort((a, b) => a - b);
    const range = steps.slice(steps.length - (uniq.length + 1));
    return { scale: d3.scaleThreshold().domain(uniq).range(range), breaks: uniq, log, min: vMin, max: vMax, range };
}

/* -----------------------------------------------
   Init / Resize
   ----------------------------------------------- */
export function initBilateralView() {
    _svg = d3.select('#bilateral-svg');
    _g = _svg.append('g');
    _gSphere = _g.append('g').attr('class', 'bil-sphere');
    _gWorld = _g.append('g').attr('class', 'bilateral-world');
    _gArcs  = _g.append('g').attr('class', 'bilateral-arcs');
    _gNodes = _g.append('g').attr('class', 'bilateral-nodes');
    _gLabels = _g.append('g').attr('class', 'bilateral-labels');

    _zoom = d3.zoom()
        .scaleExtent([0.8, 6])
        .on('zoom', (e) => _g.attr('transform', e.transform));
    _svg.call(_zoom);

    _initControls();

    let resizeTimer;
    const container = document.getElementById('panel-bilateral');
    _ro = new ResizeObserver(() => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { _resize(); updateBilateralView(); }, 100);
    });
    _ro.observe(container);
}

let _controlsInitialized = false;

function _initControls() {
    const expSelect = document.getElementById('bc-exporter');
    const swapBtn = document.getElementById('bc-swap');

    if (!expSelect || _controlsInitialized) return;
    _controlsInitialized = true;

    expSelect.addEventListener('change', () => {
        const val = expSelect.value;
        State.clearCountries();
        if (val === 'latin_america') {
            State.set('geoLevel', 'country');
            State.clearCountries();
        } else if (REGIONS[val]) {
            State.set('geoLevel', 'region');
            State.setCountries([val]);
        } else {
            State.set('geoLevel', 'country');
            State.setCountries([val]);
        }
        updateBilateralView();
    });

    const modoBox = document.getElementById('bc-modo');
    if (modoBox) {
        modoBox.setAttribute('aria-label', t('Forma del mapa'));
        modoBox.innerHTML = MODOS.map(m => `<button type="button" class="bc-modo-b" data-modo="${m}">${t(MODO_ETQ[m])}</button>`).join('');
        modoBox.querySelectorAll('.bc-modo-b').forEach(btn => btn.addEventListener('click', () => {
            _modo = btn.dataset.modo;
            updateBilateralView();
        }));
    }

    if (swapBtn) {
        swapBtn.addEventListener('click', () => {
            const current = State.get('activeIndicator');
            State.set('activeIndicator',
                current === 'bilateral_exports' ? 'bilateral_imports' : 'bilateral_exports');
        });
    }

    State.subscribe('selectedCountries', () => {
        const { code } = _getSelectedCodeAndGeo();
        if (expSelect.value !== code) expSelect.value = code;
        if (State.get('activeView') === 'bilateral') requestAnimationFrame(() => updateBilateralView());
    });
}

function _populateControls() {
    const expSelect = document.getElementById('bc-exporter');
    if (!expSelect) return;

    if (expSelect.options.length === 0) {
        const latamOpt = document.createElement('option');
        latamOpt.value = 'latin_america';
        latamOpt.textContent = t('América Latina');
        expSelect.appendChild(latamOpt);

        const regGroup = document.createElement('optgroup');
        regGroup.label = t('Regiones');
        for (const [regId, reg] of Object.entries(REGIONS)) {
            const opt = document.createElement('option');
            opt.value = regId;
            opt.textContent = reg.label;
            regGroup.appendChild(opt);
        }
        expSelect.appendChild(regGroup);

        const cGroup = document.createElement('optgroup');
        cGroup.label = t('Países');
        Object.entries(COUNTRIES)
            .filter(([, v]) => v.region)
            .sort(([, a], [, b]) => a.name.localeCompare(b.name))
            .forEach(([iso3, info]) => {
                const opt = document.createElement('option');
                opt.value = iso3;
                opt.textContent = info.name;
                cGroup.appendChild(opt);
            });
        expSelect.appendChild(cGroup);
    }

    const { code } = _getSelectedCodeAndGeo();
    expSelect.value = code;
    document.querySelectorAll('#bc-modo .bc-modo-b').forEach(b => {
        const on = b.dataset.modo === _modo;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // Rotulos del control segun el flujo: el territorio exporta o importa; el boton dice a que se cambia.
    const element = _getElement();
    const label = document.querySelector('#bilateral-controls .bc-label[for="bc-exporter"], #bilateral-controls .bc-group .bc-label');
    if (label) label.textContent = FLOW[element].who;
    const swapBtn = document.getElementById('bc-swap');
    if (swapBtn) {
        const other = element === 'export' ? t('Ver importaciones') : t('Ver exportaciones');
        swapBtn.title = other;
        swapBtn.setAttribute('aria-label', other);
        swapBtn.innerHTML = `<span aria-hidden="true">&#8644;</span><span class="bc-swap-t">${element === 'export' ? t('Importaciones') : t('Exportaciones')}</span>`;
    }
}

function _resize() {
    const container = document.getElementById('bilateral-container');
    if (!container) return;
    const svgNode = document.getElementById('bilateral-svg');
    const rect = svgNode?.getBoundingClientRect();
    _width = Math.round(rect?.width || container.clientWidth);
    _height = Math.round(rect?.height || container.clientHeight);
    if (_width === 0 || _height === 0) return;

    _svg.attr('viewBox', `0 0 ${_width} ${_height}`);

    const mobile = window.innerWidth <= 760;
    const pad = mobile ? 10 : 18;
    const fitTarget = _landFeatures
        ? { type: 'FeatureCollection', features: _landFeatures }
        : { type: 'Sphere' };
    _fittedToLand = !!_landFeatures;
    _projection = d3.geoNaturalEarth1()
        .fitExtent([[pad, mobile ? 30 : 46], [_width - pad, _height - (mobile ? 8 : 12)]], fitTarget);
    _path = d3.geoPath(_projection);
    // Si sobra alto, el mapa sube arriba y deja libre la franja de abajo para la leyenda y la lista.
    const b = _path.bounds(fitTarget);
    const top = mobile ? 30 : 16;
    if (b[0][1] > top + 4) {
        const [tx, ty] = _projection.translate();
        _projection.translate([tx, ty - (b[0][1] - top)]);
        _path = d3.geoPath(_projection);
    }
}

/* -----------------------------------------------
   Datos del año
   ----------------------------------------------- */
function _yearContext() {
    const bYears = DataLoader.getBilateralYears();
    let year = State.get('currentYear');
    if (bYears.length > 0) year = Math.max(bYears[0], Math.min(bYears[bYears.length - 1], year));
    return { year, yearIdx: bYears.indexOf(year) };
}

/* Socios con dato > 0 en el año (sin «Resto»), el valor de «Resto» y el total del año. */
function _partnerValues(code, geo, element, yearIdx, product) {
    const series = product
        ? DataLoader.getBilateralItemPartners(code, element, product, geo)
        : DataLoader.getBilateralPartners(code, element, geo);
    const values = {};
    let rest = null;
    Object.entries(series || {}).forEach(([p, s]) => {
        const v = Array.isArray(s) ? s[yearIdx] : null;
        if (v == null || !Number.isFinite(v) || v <= 0) return;
        if (p === 'Resto') rest = v; else values[p] = v;
    });
    let total = null;
    if (product) {
        const it = DataLoader.getBilateralItems(code, element, geo)?.[product];
        total = Array.isArray(it) ? it[yearIdx] : null;
    } else {
        const t = DataLoader.getBilateralTotal(code, element, geo);
        total = Array.isArray(t) ? t[yearIdx] : null;
    }
    if (!(total > 0)) total = null;
    return { values, rest, total };
}

/* Productos de un socio en ese año, de itemPartners (los 20 productos y 10 socios por producto que publica la base). */
function _partnerProductsOfYear(code, geo, element, partner, yearIdx) {
    const items = DataLoader.getBilateralData?.()?.[geo === 'country' ? 'countries' : 'regions']?.[code]?.[element]?.itemPartners || {};
    const out = [];
    Object.entries(items).forEach(([item, partners]) => {
        const v = partners?.[partner]?.[yearIdx];
        if (v != null && Number.isFinite(v) && v > 0) out.push({ item, value: v });
    });
    return out.sort((a, b) => b.value - a.value);
}

/* -----------------------------------------------
   Update
   ----------------------------------------------- */
export async function updateBilateralView() {
    if (State.get('activeView') !== 'bilateral') return;

    _populateControls();

    const selBar = document.getElementById('selection-bar');
    if (selBar) selBar.style.display = 'none';

    if (!_worldTopo) await _loadWorld();
    if (!DataLoader.isBilateralLoaded()) await DataLoader.loadBilateral();
    if (!_worldGeo || !_width || !_projection || !_fittedToLand) {
        _resize();
        if (!_worldGeo || !_width) {
            requestAnimationFrame(() => updateBilateralView());
            return;
        }
    }

    const element = _getElement();
    const flow = FLOW[element];
    const { code, geo } = _getSelectedCodeAndGeo();
    const { year, yearIdx } = _yearContext();
    const entityName = _getEntityName(code, geo);

    const cropItem = State.get('cropItem');
    let product = cropItem && cropItem !== 'all' ? cropItem : null;
    if (product) {
        const ip = DataLoader.getBilateralItemPartners(code, element, product, geo);
        const any = Object.values(ip || {}).some(s => Array.isArray(s) && s.some(v => v != null && v > 0));
        if (!any) {
            State.set('cropItem', 'all');
            State.set('cropCategory', 'all');
            product = null;
        }
    }

    const { values, rest, total } = yearIdx >= 0 ? _partnerValues(code, geo, element, yearIdx, product) : { values: {}, rest: null, total: null };
    const sorted = Object.entries(values).sort((a, b) => b[1] - a[1]);
    const selectedPartners = State.get('selectedPartners') || [];
    const chosen = selectedPartners.length > 0
        ? selectedPartners.map(n => [n, values[n]]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
        : sorted.slice(0, Math.min(_topN, sorted.length));

    const modo = _modo;
    const choro = modo === 'coropletas';
    const allValues = sorted.map(([, v]) => v);
    const cls = allValues.length ? _classScale(allValues, flow.steps) : null;
    // Solo las coropletas colorean por clases; burbujas y flujos van en el color del sentido (tamaño = toneladas).
    const colorOf = v => (!(v > 0) ? LAND : choro && cls ? cls.scale(v) : flow.arc);
    const mobile = window.innerWidth <= 760;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const highlighted = _getHighlightedISO3s(code, geo);

    if (modo === 'cintas') {
        _dibujarCintas({ code, geo, element, flow, year, yearIdx, product, total, entityName, selectedPartners, mobile, reduceMotion });
        return;
    }
    _modoMapa();

    // Socio por nombre de world-110m (para pintar paises)
    const partnerByGeo = new Map();
    Object.keys(values).forEach(p => partnerByGeo.set(_partnerGeoName(p), p));

    /* -- Fondo: esfera suave -- */
    _gSphere.selectAll('*').remove();
    _gSphere.append('path')
        .datum({ type: 'Sphere' })
        .attr('d', _path)
        .attr('fill', '#f3ecdf')
        .attr('stroke', '#e3d5bc')
        .attr('stroke-width', 0.8);
    _gSphere.append('path')
        .datum(d3.geoGraticule10())
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', '#e3d5bc')
        .attr('stroke-width', 0.4)
        .attr('stroke-opacity', 0.7);

    /* -- Paises -- */
    _gWorld.selectAll('*').remove();
    _gWorld.selectAll('path.bilateral-country')
        .data(_landFeatures, d => d.properties.name)
        .enter()
        .append('path')
        .attr('class', d => {
            const n = d.properties.name;
            const iso = GEO_TO_ISO3[n];
            return 'bilateral-country' + (iso && LATAM_ISO3.has(iso) ? ' is-latam' : '') + (partnerByGeo.has(n) ? ' is-partner' : '');
        })
        .attr('d', _path)
        .attr('fill', d => {
            const n = d.properties.name;
            const iso = GEO_TO_ISO3[n];
            if (iso && highlighted.has(iso)) return SOURCE_FILL;
            const p = partnerByGeo.get(n);
            if (p && choro) return colorOf(values[p]);
            if (LATAM_GEO.has(n)) return LAND_LATAM;
            return LAND;
        })
        .attr('stroke', d => (highlighted.has(GEO_TO_ISO3[d.properties.name]) ? SOURCE_STROKE : BORDER))
        .attr('stroke-width', d => (highlighted.has(GEO_TO_ISO3[d.properties.name]) ? 1.1 : 0.55))
        .attr('stroke-linejoin', 'round')
        .style('cursor', d => (LATAM_GEO.has(d.properties.name) || partnerByGeo.has(d.properties.name) ? 'pointer' : 'default'))
        .on('click', (event, d) => {
            const iso3 = GEO_TO_ISO3[d.properties.name];
            if (iso3 && LATAM_ISO3.has(iso3)) {
                if (State.get('geoLevel') !== 'country') State.set('geoLevel', 'country');
                const sel = State.get('selectedCountries') || [];
                if (sel.length === 1 && sel[0] === iso3) State.clearCountries();
                else State.setCountries([iso3]);
            }
        })
        .on('mouseenter', (event, d) => {
            const p = partnerByGeo.get(d.properties.name);
            if (p) {
                _focusPartner(p);
                _partnerTooltip(event, p);
            } else if (LATAM_GEO.has(d.properties.name)) {
                const iso3 = GEO_TO_ISO3[d.properties.name];
                showTooltip(event, {
                    title: COUNTRIES[iso3]?.name || d.properties.name,
                    sub: highlighted.has(iso3) ? t('{flow} de {name} · clic para quitar', { flow: flow.label, name: _esc(entityName) }) : t('Clic para ver sus socios'),
                });
            }
        })
        // Solo socios y paises de America Latina llevan puntero; en el resto no se enseña una caja vacia
        .on('mousemove', (event, d) => {
            if (partnerByGeo.has(d.properties.name) || LATAM_GEO.has(d.properties.name)) showTooltip(event);
        })
        .on('mouseleave', () => { _focusPartner(null); hideTooltip(); });

    /* -- Arcos y nodos -- */
    _gArcs.selectAll('*').remove();
    _gNodes.selectAll('*').remove();
    _gLabels.selectAll('*').remove();

    const srcFeats = [...highlighted].map(iso => _featureByGeoName(ISO3_TO_GEO[iso])).filter(Boolean);
    const sourceLonLat = srcFeats.length === 1
        ? _mainCentroid(srcFeats[0])
        : (srcFeats.length ? d3.geoCentroid({ type: 'FeatureCollection', features: srcFeats }) : null);
    const sourcePx = sourceLonLat ? _projection(sourceLonLat) : null;
    const notPlaced = [];

    function _partnerTooltip(event, p) {
        const v = values[p];
        const share = total ? (v / total) * 100 : null;
        const prods = product ? [] : _partnerProductsOfYear(code, geo, element, p, yearIdx).slice(0, 3);
        const prodTxt = prods.length
            ? `<br><span class="bil-tt-k">${t('Productos ese año')}</span><br>${prods.map(x => `${_esc(shortItemLabel(x.item))}: ${_fmtT(x.value)}`).join('<br>')}`
            : '';
        const fl = flow.label.toLowerCase();
        const what = product ? tt(`${fl} de ${_esc(shortItemLabel(product))}`, `${fl} of ${_esc(shortItemLabel(product))}`) : fl;
        showTooltip(event, {
            title: `${_esc(partnerLabel(p))} · ${year}`,
            value: `<b>${_fmtT(v)}</b>${share != null ? ` · ${_fmtPct(share)}` : ''}`,
            sub: (share != null ? tt(`${_fmtPct(share)} de las ${what} de ${_esc(entityName)} (socio / total del año, cálculo del visor)`, `${_fmtPct(share)} of ${_esc(entityName)}'s ${what} (partner / total for the year, viewer calculation)`) : `${_esc(entityName)}`) + prodTxt,
        });
    }

    let tamLeyenda = null;   // escala de tamaño (burbujas) o de grosor (flujos) para la leyenda

    if (modo === 'burbujas' && sorted.length > 0) {
        /* Burbujas: un círculo por socio con dato, área proporcional a las toneladas (radio = raíz). Las grandes
           debajo y las pequeñas encima, para que ninguna quede tapada. Rótulos solo para los N elegidos. */
        const rMax = mobile ? 24 : 38;
        const rScale = d3.scaleSqrt().domain([0, d3.max(allValues) || 1]).range([0, rMax]);
        tamLeyenda = { tipo: 'burbujas', scale: rScale, max: d3.max(allValues) };
        const pts = [];
        sorted.forEach(([p, v]) => {
            const ll = _partnerLonLat(p);
            const xy = ll ? _projection(ll) : null;
            if (!xy) { notPlaced.push(p); return; }
            pts.push({ p, v, x: xy[0], y: xy[1], r: Math.max(2.5, rScale(v)) });
        });
        const chosenSet = new Set(chosen.map(([p]) => p));
        pts.forEach((d, i) => {
            const c = _gNodes.append('circle')
                .attr('class', 'bil-bub' + (chosenSet.has(d.p) ? ' is-top' : ''))
                .attr('data-partner', d.p)
                .attr('cx', d.x).attr('cy', d.y)
                .attr('r', reduceMotion ? d.r : 0)
                .attr('fill', flow.arc)
                .attr('fill-opacity', chosenSet.has(d.p) ? 0.55 : 0.38)
                .attr('stroke', flow.steps[flow.steps.length - 1])
                .attr('stroke-opacity', 0.75)
                .attr('stroke-width', 1)
                .style('cursor', 'pointer')
                .on('mouseenter', (event) => { _focusPartner(d.p); _partnerTooltip(event, d.p); })
                .on('mousemove', (event) => showTooltip(event))
                .on('mouseleave', () => { _focusPartner(null); hideTooltip(); });
            if (!reduceMotion) c.transition().duration(650).delay(Math.min(i, 20) * 35).ease(d3.easeBackOut.overshoot(1.2)).attr('r', d.r);
        });
        if (sourcePx) {
            _gNodes.append('circle')
                .attr('cx', sourcePx[0]).attr('cy', sourcePx[1]).attr('r', 4.5)
                .attr('fill', SOURCE_STROKE).attr('stroke', '#fffaf1').attr('stroke-width', 1.6)
                .attr('pointer-events', 'none');
        }
        const top = pts.filter(d => chosenSet.has(d.p));
        _drawPartnerLabels(
            top.map((d, i) => ({ p: d.p, name: partnerLabel(d.p), value: fmt(d.v) + ' t', x: d.x, y: d.y, r: d.r, delay: 35 * i + 400 })),
            [...top.map(d => ({ x: d.x, y: d.y, r: d.r })), ...(sourcePx ? [{ x: sourcePx[0], y: sourcePx[1], r: 5 }] : [])]
        );
    }

    // Arcos de flujo del territorio a sus socios: en coropletas y, debajo de las burbujas, también en burbujas (Juan,
    // 3-dic-2026: «en bilateral por supuesto con flujos entre países como ya estaba lo primero»)
    if (sourcePx && chosen.length > 0) {
        const maxVal = d3.max(chosen, d => d[1]) || 1;
        const wScale = d3.scaleSqrt().domain([0, maxVal]).range([0, mobile ? 12 : 18]);
        const arcs = [];
        chosen.forEach(([p, v], i) => {
            const ll = _partnerLonLat(p);
            const tp = ll ? _projection(ll) : null;
            if (!tp) { notPlaced.push(p); return; }
            const a = element === 'export' ? sourcePx : tp;
            const b = element === 'export' ? tp : sourcePx;
            const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
            const dx = b[0] - a[0], dy = b[1] - a[1];
            const dist = Math.hypot(dx, dy) || 1;
            let nx = -dy / dist, ny = dx / dist;
            if (ny > 0) { nx = -nx; ny = -ny; }                       // el arco siempre se curva hacia arriba
            const lift = Math.min(dist * 0.32, 150) + (i % 3) * 6;     // un poco distinto para que no se monten
            const c = [mx + nx * lift, Math.max(8, my + ny * lift)];
            arcs.push({ p, v, i, a, b, c, tp, d: `M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`, w: Math.max(1.6, wScale(v)) });
        });

        // Los gruesos debajo, los finos encima
        arcs.sort((x, y) => y.v - x.v).forEach(arc => {
            const g = _gArcs.append('g').attr('class', 'bil-arc').attr('data-partner', arc.p);
            const main = g.append('path')
                .attr('class', 'bil-arc-main')
                .attr('d', arc.d)
                .attr('fill', 'none')
                .attr('stroke', flow.arc)
                .attr('stroke-width', arc.w)
                .attr('stroke-linecap', 'round')
                .attr('stroke-opacity', modo === 'burbujas' ? 0.5 : 0.62);
            g.append('path')
                .attr('class', 'bil-arc-flow' + (reduceMotion ? '' : ' is-moving'))
                .attr('d', arc.d)
                .attr('fill', 'none')
                .attr('stroke', '#fff7ea')
                .attr('stroke-width', Math.max(1, Math.min(2.2, arc.w * 0.22)))
                .attr('stroke-linecap', 'round')
                .attr('stroke-dasharray', '2 9')
                .attr('stroke-opacity', 0.9)
                .attr('pointer-events', 'none');
            // Zona de puntero mas ancha que el trazo
            g.append('path')
                .attr('d', arc.d)
                .attr('fill', 'none')
                .attr('stroke', 'transparent')
                .attr('stroke-width', Math.max(10, arc.w + 6))
                .style('cursor', 'pointer')
                .on('mouseenter', (event) => { _focusPartner(arc.p); _partnerTooltip(event, arc.p); })
                .on('mousemove', (event) => showTooltip(event))
                .on('mouseleave', () => { _focusPartner(null); hideTooltip(); });
            if (!reduceMotion) {
                const len = main.node().getTotalLength();
                main.attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len)
                    .transition().duration(700).delay(60 * arc.i).ease(d3.easeCubicOut)
                    .attr('stroke-dashoffset', 0)
                    .on('end', function () { d3.select(this).attr('stroke-dasharray', null); });
            }
        });

        // Nodo en cada socio (radio segun el grosor del arco) y en el origen; con burbujas, ya están las burbujas y sus rótulos
        if (modo !== 'burbujas') arcs.forEach(arc => {
            _gNodes.append('circle')
                .attr('class', 'bil-node')
                .attr('data-partner', arc.p)
                .attr('cx', arc.tp[0]).attr('cy', arc.tp[1])
                .attr('r', Math.max(2.5, arc.w * 0.32 + 1.5))
                .attr('fill', colorOf(arc.v))
                .attr('stroke', '#fffaf1')
                .attr('stroke-width', 1.4)
                .attr('pointer-events', 'none');
        });
        if (modo !== 'burbujas') _gNodes.append('circle')   // con burbujas, el origen ya está pintado
            .attr('cx', sourcePx[0]).attr('cy', sourcePx[1])
            .attr('r', 4.5)
            .attr('fill', SOURCE_STROKE)
            .attr('stroke', '#fffaf1')
            .attr('stroke-width', 1.6)
            .attr('pointer-events', 'none');

        const nodeR = arc => Math.max(2.5, arc.w * 0.32 + 1.5);
        if (modo !== 'burbujas') _drawPartnerLabels(
            [...arcs].sort((x, y) => y.v - x.v).map(arc => ({
                p: arc.p,
                name: partnerLabel(arc.p),
                value: fmt(arc.v) + ' t',
                x: arc.tp[0], y: arc.tp[1],
                r: nodeR(arc),
                delay: 60 * arc.i + 350,
            })),
            [...arcs.map(arc => ({ x: arc.tp[0], y: arc.tp[1], r: nodeR(arc) })), { x: sourcePx[0], y: sourcePx[1], r: 5 }]
        );
    }

    // Puntos de socios pequenos sin arco (los que estan coloreados pero no entre los N elegidos). En flujos no hay
    // relleno de países: todos los socios sin arco llevan su punto, para que se vea que existen.
    if (modo !== 'burbujas') Object.keys(values).forEach(p => {
        if (chosen.some(([q]) => q === p)) return;
        if (choro && _featureByGeoName(_partnerGeoName(p))) return;
        const ll = choro ? PARTNER_POINTS[p] : _partnerLonLat(p);
        const px = ll ? _projection(ll) : null;
        if (!px) return;
        _gNodes.append('circle')
            .attr('class', 'bil-node')
            .attr('data-partner', p)
            .attr('cx', px[0]).attr('cy', px[1]).attr('r', 3)
            .attr('fill', colorOf(values[p]))
            .attr('stroke', '#fffaf1').attr('stroke-width', 1);
    });

    document.getElementById('bilateral-year').textContent = year;
    _updateLegend({ entityName, element, product, year, cls, hasPartners: allValues.length > 0, modo, tamLeyenda });
    _updateInfoPanel({ entityName, element, year, sorted, chosen, rest, total, product, selectedPartners, colorOf, notPlaced });
}

/* -----------------------------------------------
   Cintas (Sankey): productos del año -> socios
   Juan (3-dic-2026): «segundo otra cosa chula y moderna, no picos». Cada cinta va de un producto a un socio con el
   grosor de sus toneladas ese año. Datos: itemPartners de data/bilateral.json (los productos y socios que desglosa
   la base); «Otros socios» junta los socios fuera de los diez primeros y el «Resto» de cada producto. Los productos
   sin reparto por socio no entran, y la nota dice qué parte del total del año se ve. Nada estimado.
   ----------------------------------------------- */
function _modoMapa() {
    // vuelve el mapa: zoom, leyenda, lista y alto del panel (las cintas los cambian)
    if (_svg.style('height') && _svg.node().style.height) { _svg.style('height', null); _resize(); }
    _svg.call(_zoom);
    const legend = document.getElementById('bilateral-legend');
    if (legend) legend.style.display = '';
}

function _dibujarCintas({ code, geo, element, flow, year, yearIdx, product, total, entityName, selectedPartners, mobile, reduceMotion }) {
    [_gSphere, _gWorld, _gArcs, _gNodes, _gLabels].forEach(g => g.selectAll('*').remove());
    _svg.on('.zoom', null);
    _g.attr('transform', null);
    const legend = document.getElementById('bilateral-legend');
    if (legend) legend.style.display = 'none';
    const panel = document.getElementById('bilateral-info');
    if (panel) panel.style.display = 'none';
    document.getElementById('bilateral-year').textContent = year;

    const W = _width, H = _height;
    const val = s => (Array.isArray(s) && yearIdx >= 0 && Number.isFinite(s[yearIdx]) && s[yearIdx] > 0 ? s[yearIdx] : 0);
    const items = DataLoader.getBilateralItems(code, element, geo) || {};
    const nombres = product ? [product] : Object.keys(items).filter(n => n !== 'Resto');
    // producto -> {socio: t} del año
    const porProd = nombres.map(n => {
        const ps = DataLoader.getBilateralItemPartners(code, element, n, geo) || {};
        const m = {};
        Object.entries(ps).forEach(([pn, sr]) => { const v = val(sr); if (v > 0) m[pn] = v; });
        return { n, m, v: Object.values(m).reduce((a, b) => a + b, 0) };
    }).filter(x => x.v > 0).sort((a, b) => b.v - a.v);

    const fs = mobile ? 10 : 11.5;
    const titulo = `${product ? `${tt(`${flow.label} de ${entityName}`, `${flow.label} of ${entityName}`)} · ${shortItemLabel(product)}` : tt(`${flow.label} de ${entityName}`, `${flow.label} of ${entityName}`)} · ${year}`;
    const cab = _gLabels.append('g').attr('class', 'bil-cin-cab');
    cab.append('text').attr('x', 16).attr('y', 24).attr('font-size', 12).attr('font-weight', 700)
        .attr('letter-spacing', '.08em').attr('fill', '#1e1812').text(titulo.toUpperCase());
    if (!porProd.length) {
        cab.append('text').attr('x', 16).attr('y', 46).attr('font-size', 12.5).attr('fill', '#6b5b49')
            .text(t('Sin productos con reparto por socio en {year}.', { year }));
        return;
    }

    const nProd = product ? 1 : (mobile ? 6 : 9);
    const prods = porProd.slice(0, nProd);
    const otrosP = porProd.slice(nProd);
    if (otrosP.length) {
        const m = {};
        otrosP.forEach(x => Object.entries(x.m).forEach(([pn, v]) => { m[pn] = (m[pn] || 0) + v; }));
        prods.push({ n: '__otros__', m, v: otrosP.reduce((a, x) => a + x.v, 0), otros: otrosP.length });
    }
    // socios: los elegidos a mano o los diez primeros; el resto (y el «Resto» de cada producto) en «Otros socios»
    const sumaSocio = {};
    prods.forEach(x => Object.entries(x.m).forEach(([pn, v]) => { if (pn !== 'Resto') sumaSocio[pn] = (sumaSocio[pn] || 0) + v; }));
    const orden = Object.entries(sumaSocio).sort((a, b) => b[1] - a[1]).map(([pn]) => pn);
    const visibles = selectedPartners.length ? orden.filter(pn => selectedPartners.includes(pn)) : orden.slice(0, mobile ? 7 : 10);
    const visSet = new Set(visibles);
    const OTROS_S = '__otros_socios__';
    const socioDe = pn => (visSet.has(pn) ? pn : OTROS_S);
    const links = [];
    prods.forEach((x, i) => Object.entries(x.m).forEach(([pn, v]) => links.push({ p: x.n, pi: i, s: socioDe(pn), v })));
    // juntar los enlaces repetidos (varios socios en «Otros socios»)
    const lk = new Map();
    links.forEach(l => { const k = `${l.p}|${l.s}`; const o = lk.get(k); if (o) o.v += l.v; else lk.set(k, { ...l }); });
    const L = [...lk.values()];
    const socios = [...visibles, ...(L.some(l => l.s === OTROS_S) ? [OTROS_S] : [])];
    const vSocio = Object.fromEntries(socios.map(sn => [sn, L.filter(l => l.s === sn).reduce((a, l) => a + l.v, 0)]));
    const suma = prods.reduce((a, x) => a + x.v, 0);

    const color = (x, i) => (x.n === '__otros__' ? '#bdb3a3' : CAT_COLORS[i % CAT_COLORS.length]);
    const nomP = x => (x.n === '__otros__' ? t('Otros {n} productos', { n: x.otros }) : shortItemLabel(x.n));
    const nomS = sn => (sn === OTROS_S ? t('Otros socios') : partnerLabel(sn));

    // geometría
    const top = 76, bottom = 22;
    // ancho de cada columna de rótulos medido con la letra real (nombre + toneladas), con tope
    const anchoRot = (arr, nom, v) => Math.max(...arr.map(x => _labelWidth(nom(x), `${fmt(v(x))} t`, fs))) + 14;
    const nodeW = mobile ? 9 : 12;
    const tope = W * (mobile ? 0.36 : 0.3);
    const xl = Math.min(tope, anchoRot(prods, nomP, x => x.v) + 6);
    const xr = W - Math.min(tope, anchoRot(socios, nomS, sn => vSocio[sn]) + 6) - nodeW;
    const pad = mobile ? 5 : 7;
    let h = Math.max(80, H - top - bottom);
    // en móvil el panel es bajo: el diagrama crece hacia abajo lo que haga falta para que cada nodo lleve su rótulo
    const necesita = Math.max(prods.length, socios.length) * (fs + 12);
    if (mobile && necesita > h) {
        h = necesita;
        const alto = top + h + bottom;
        _svg.attr('viewBox', `0 0 ${W} ${alto}`).style('height', `${alto}px`);
    }
    const k = Math.min((h - pad * (prods.length - 1)) / suma, (h - pad * (socios.length - 1)) / suma);
    const col = (arr, vOf) => {
        const alto = arr.reduce((a, x) => a + vOf(x) * k, 0) + pad * (arr.length - 1);
        let y = top + (h - alto) / 2;
        return arr.map(x => { const r = { y, hh: vOf(x) * k }; y += r.hh + pad; return r; });
    };
    const posP = col(prods, x => x.v);
    const posS = col(socios, sn => vSocio[sn]);

    // offsets: en cada producto, los socios en su orden; en cada socio, los productos en su orden
    const offP = posP.map(p => p.y), offS = posS.map(p => p.y);
    const sIdx = Object.fromEntries(socios.map((sn, i) => [sn, i]));
    L.sort((a, b) => a.pi - b.pi || sIdx[a.s] - sIdx[b.s]);
    const xm = (xl + nodeW + xr) / 2;
    L.forEach(l => {
        const w = l.v * k, si = sIdx[l.s];
        l.y0 = offP[l.pi]; offP[l.pi] += w;
        l.w = w; l.si = si;
    });
    [...L].sort((a, b) => a.si - b.si || a.pi - b.pi).forEach(l => { l.y1 = offS[l.si]; offS[l.si] += l.w; });

    const gL = _gArcs.append('g').attr('class', 'bil-cintas');
    const fl = flow.label.toLowerCase();
    const enfoque = (fn) => {
        gL.selectAll('path.bil-cin').classed('is-dim', d => fn && !fn(d));
    };
    gL.selectAll('path.bil-cin').data(L).enter().append('path')
        .attr('class', 'bil-cin')
        .attr('d', l => `M${xl + nodeW},${l.y0}C${xm},${l.y0} ${xm},${l.y1} ${xr},${l.y1}L${xr},${l.y1 + l.w}C${xm},${l.y1 + l.w} ${xm},${l.y0 + l.w} ${xl + nodeW},${l.y0 + l.w}Z`)
        .attr('fill', l => color(prods[l.pi], l.pi))
        .attr('fill-opacity', 0.5)
        .style('cursor', 'pointer')
        .on('mouseenter', (ev, l) => {
            enfoque(d => d === l);
            const x = prods[l.pi];
            showTooltip(ev, {
                title: `${_esc(nomP(x))} → ${_esc(nomS(l.s))} · ${year}`,
                value: `<b>${_fmtT(l.v)}</b>`,
                sub: tt(`${_fmtPct((l.v / x.v) * 100)} de las ${fl} de ${_esc(nomP(x))} de ${_esc(entityName)} con reparto por socio (cálculo del visor)`,
                        `${_fmtPct((l.v / x.v) * 100)} of ${_esc(entityName)}'s ${fl} of ${_esc(nomP(x))} with a partner split (viewer calculation)`),
            });
        })
        .on('mousemove', ev => showTooltip(ev))
        .on('mouseleave', () => { enfoque(null); hideTooltip(); })
        .attr('opacity', reduceMotion ? 1 : 0)
        .transition().duration(reduceMotion ? 0 : 650).delay((l, i) => (reduceMotion ? 0 : 120 + Math.min(i, 40) * 14))
        .attr('opacity', 1);

    // nodos y rótulos
    const rotulo = (g, x, y, hh, anchor, nombre, valor) => {
        if (hh < fs * 0.75 && hh < 6) return;   // demasiado fino: queda en el puntero
        const cabe = (anchor === 'end' ? x : W - x) - 4;   // si no cabe, el nombre se acorta (entero en el puntero)
        while (nombre.length > 4 && _labelWidth(nombre, valor, fs) > cabe) nombre = nombre.slice(0, -2).trimEnd() + '…';
        const tx = g.append('text').attr('x', x).attr('y', y + hh / 2).attr('dy', '0.35em').attr('text-anchor', anchor)
            .attr('font-size', `${fs}px`).attr('paint-order', 'stroke').attr('stroke', '#f7f1e6').attr('stroke-width', 3);
        tx.append('tspan').attr('font-weight', 700).attr('fill', '#1e1812').text(nombre);
        tx.append('tspan').attr('dx', 5).attr('font-weight', 500).attr('fill', '#6b5b49').text(valor);
    };
    const gN = _gNodes.append('g').attr('class', 'bil-cin-nodos');
    prods.forEach((x, i) => {
        const r = posP[i];
        gN.append('rect').attr('x', xl).attr('y', r.y).attr('width', nodeW).attr('height', Math.max(1, r.hh))
            .attr('fill', color(x, i)).style('cursor', 'pointer')
            .on('mouseenter', ev => { enfoque(d => d.pi === i); showTooltip(ev, { title: `${_esc(nomP(x))} · ${year}`, value: `<b>${_fmtT(x.v)}</b>`, sub: total ? tt(`${_fmtPct((x.v / total) * 100)} del total del año (cálculo del visor)`, `${_fmtPct((x.v / total) * 100)} of the year total (viewer calculation)`) : '' }); })
            .on('mousemove', ev => showTooltip(ev)).on('mouseleave', () => { enfoque(null); hideTooltip(); });
        rotulo(_gLabels, xl - 8, r.y, r.hh, 'end', nomP(x), `${fmt(x.v)} t`);
    });
    socios.forEach((sn, i) => {
        const r = posS[i];
        gN.append('rect').attr('x', xr).attr('y', r.y).attr('width', nodeW).attr('height', Math.max(1, r.hh))
            .attr('fill', sn === OTROS_S ? '#bdb3a3' : flow.steps[flow.steps.length - 1]).style('cursor', 'pointer')
            .on('mouseenter', ev => { enfoque(d => d.s === sn); showTooltip(ev, { title: `${_esc(nomS(sn))} · ${year}`, value: `<b>${_fmtT(vSocio[sn])}</b>`, sub: total ? tt(`${_fmtPct((vSocio[sn] / total) * 100)} del total del año (cálculo del visor)`, `${_fmtPct((vSocio[sn] / total) * 100)} of the year total (viewer calculation)`) : '' }); })
            .on('mousemove', ev => showTooltip(ev)).on('mouseleave', () => { enfoque(null); hideTooltip(); });
        rotulo(_gLabels, xr + nodeW + 8, r.y, r.hh, 'start', nomS(sn), `${fmt(vSocio[sn])} t`);
    });
    // nota: qué parte del total del año se ve
    const parte = total ? Math.min(100, (suma / total) * 100) : null;
    const notas = [t(element === 'export' ? 'Productos (izquierda) y destinos (derecha); grosor = toneladas.' : 'Productos (izquierda) y orígenes (derecha); grosor = toneladas.'),
        ...(parte != null && parte < 99.5 ? [t('Se ve el {p} del total del año: los productos que la base reparte por socio.', { p: _fmtPct(parte) })] : [])];
    notas.forEach((n, i) => cab.append('text').attr('x', 16).attr('y', 41 + i * 15).attr('font-size', mobile ? 10 : 12)
        .attr('fill', '#6b5b49').text(n));
}

/* Resalta un socio (arco, nodo, rotulo y pais) y apaga los demas. null = todos normales. */
function _focusPartner(p) {
    const on = p != null;
    _gArcs.selectAll('.bil-arc').classed('is-dim', function () { return on && this.getAttribute('data-partner') !== p; });
    _gLabels.selectAll('.bil-label').classed('is-dim', function () { return on && this.getAttribute('data-partner') !== p; });
    _gNodes.selectAll('.bil-bub').classed('is-dim', function () { return on && this.getAttribute('data-partner') !== p; });
    d3.selectAll('#bilateral-info .bil-row').classed('is-focus', function () { return on && this.getAttribute('data-partner') === p; });
}

/* -----------------------------------------------
   Rotulos de socios: nombre en espanol + toneladas, sin pisarse
   Coordinador (1-dic-2026): en Asia oriental China, Corea del Sur y Japon se montaban. Ahora cada rotulo se mide
   con la letra real y se coloca por orden de toneladas en el primer sitio libre (derecha, izquierda, arriba o abajo,
   y si hace falta mas lejos con linea guia). Si no cabe en ningun sitio no se pinta: el socio sigue en el arco,
   el puntero y la lista.
   ----------------------------------------------- */
let _labelCtx = null;
function _labelWidth(name, value, fs) {
    if (!_labelCtx) _labelCtx = document.createElement('canvas').getContext('2d');
    _labelCtx.font = `700 ${fs}px "Instrument Sans", system-ui, sans-serif`;
    const a = _labelCtx.measureText(name).width;
    _labelCtx.font = `500 ${fs}px "Instrument Sans", system-ui, sans-serif`;
    return a + 5 + _labelCtx.measureText(value).width + 4;   // + dx del valor + halo
}

function _drawPartnerLabels(labels, obstacles = []) {
    const mobile = window.innerWidth <= 760;
    const fs = mobile ? 10 : 11.5;
    const h = fs + 5;
    const pad = 2;
    const taken = obstacles.map(o => ({ x0: o.x - o.r - 1, x1: o.x + o.r + 1, y0: o.y - o.r - 1, y1: o.y + o.r + 1 }));
    const hit = (a, b) => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;
    const inside = b => b.x0 >= 4 && b.x1 <= _width - 4 && b.y0 >= 4 && b.y1 <= _height - 4;

    const placed = [];
    labels.forEach(l => {
        const w = _labelWidth(l.name, l.value, fs);
        const gap = l.r + 5;
        // Candidatos: al lado (derecha/izquierda) a la altura del punto, encima y debajo centrados, y luego
        // desplazados en vertical y algo mas lejos, con linea guia.
        const cands = [
            { anchor: 'start', lx: l.x + gap, ly: l.y },
            { anchor: 'end', lx: l.x - gap, ly: l.y },
            { anchor: 'middle', lx: l.x, ly: l.y - gap - h / 2 + 2 },
            { anchor: 'middle', lx: l.x, ly: l.y + gap + h / 2 - 2 },
        ];
        [1, 2, 3, 4, 5].forEach(k => {
            [-1, 1].forEach(sgn => {
                const dy = sgn * k * (h + 2);
                cands.push({ anchor: 'start', lx: l.x + gap + 10 + k * 4, ly: l.y + dy, guide: true });
                cands.push({ anchor: 'end', lx: l.x - gap - 10 - k * 4, ly: l.y + dy, guide: true });
            });
        });
        const boxOf = c => {
            const x0 = c.anchor === 'start' ? c.lx : c.anchor === 'end' ? c.lx - w : c.lx - w / 2;
            return { x0, x1: x0 + w, y0: c.ly - h / 2, y1: c.ly + h / 2 };
        };
        const ok = cands.find(c => {
            const b = boxOf(c);
            return inside(b) && !taken.some(t => hit(b, t));
        });
        if (!ok) return;   // no cabe: queda el arco, el puntero y la lista
        taken.push(boxOf(ok));
        placed.push({ ...l, ...ok });
    });

    placed.forEach(q => {
        const g = _gLabels.append('g')
            .attr('class', 'bil-label')
            .attr('data-partner', q.p)
            .attr('opacity', 0)
            .attr('pointer-events', 'none');
        if (q.guide) {
            g.append('line')
                .attr('x1', q.x).attr('y1', q.y)
                .attr('x2', q.lx + (q.anchor === 'start' ? -3 : 3)).attr('y2', q.ly)
                .attr('stroke', '#6b5b49').attr('stroke-width', 0.8).attr('stroke-opacity', 0.6);
        }
        const t = g.append('text')
            .attr('x', q.lx).attr('y', q.ly).attr('dy', '0.35em')
            .attr('text-anchor', q.anchor)
            .attr('font-size', `${fs}px`)
            .attr('paint-order', 'stroke')
            .attr('stroke', '#f7f1e6').attr('stroke-width', 3.5).attr('stroke-linejoin', 'round');
        t.append('tspan').attr('font-weight', 700).attr('fill', '#1e1812').text(q.name);
        t.append('tspan').attr('dx', 5).attr('font-weight', 500).attr('fill', '#6b5b49').text(q.value);
        g.transition().duration(380).delay(q.delay).attr('opacity', 1);
    });
    return labels.length - placed.length;
}

/* -----------------------------------------------
   Leyenda
   ----------------------------------------------- */
/* Muestras de la leyenda de tamaño: el máximo redondeado y dos fracciones (1/4 y 1/16 del máximo). */
function _muestrasTam(max) {
    return [...new Set([max, max / 4, max / 16].map(_nice2))].filter(v => v > 0);
}

function _updateLegend({ entityName, element, product, year, cls, hasPartners, modo, tamLeyenda }) {
    const legend = document.getElementById('bilateral-legend');
    if (!legend) return;
    const flow = FLOW[element];
    legend.classList.add('bil-legend');
    const productLabel = product ? ` · ${_esc(shortItemLabel(product))}` : '';
    const title = `${tt(`${flow.label} de ${_esc(entityName)}`, `${flow.label} of ${_esc(entityName)}`)}${productLabel} · ${year}`;

    if (!hasPartners || !cls) {
        legend.innerHTML = `<div class="map-legend-title">${title}</div>
            <div class="bil-legend-empty">${t('Sin socios con dato en este año.')}</div>`;
        return;
    }
    const keysComunes = `
            <span><i class="bil-key-sw" style="background:${SOURCE_FILL};border-color:${SOURCE_STROKE}"></i>${_esc(entityName)}</span>
            <span><i class="bil-key-sw" style="background:${LAND}"></i>${t('Sin desglose (en «Resto»)')}</span>`;
    if (modo === 'burbujas' && tamLeyenda) {
        const ms = _muestrasTam(tamLeyenda.max);
        const R = tamLeyenda.scale(ms[0]);
        const W = Math.ceil(2 * R + 4), H = Math.ceil(2 * R + 4);
        const circ = ms.map(v => {
            const r = tamLeyenda.scale(v);
            const cy = H - 2 - r;
            return `<circle cx="${R + 2}" cy="${cy}" r="${r}" fill="${flow.arc}" fill-opacity="0.18" stroke="${flow.steps[flow.steps.length - 1]}" stroke-width="1"/>
                <line x1="${R + 2}" y1="${cy - r}" x2="${2 * R + 14}" y2="${cy - r}" stroke="#6b5b49" stroke-width="0.6" stroke-dasharray="2 2"/>
                <text x="${2 * R + 17}" y="${cy - r}" dy="0.35em" font-size="10.5" fill="#4a3d30">${fmt(v)} t</text>`;
        }).join('');
        legend.innerHTML = `
        <div class="map-legend-title">${title}</div>
        <div class="bil-legend-sub">${t('Toneladas por socio: el área del círculo es proporcional')}</div>
        <svg class="bil-legend-bub" width="${W + 80}" height="${H}" viewBox="0 0 ${W + 80} ${H}" aria-hidden="true">${circ}</svg>
        <div class="bil-legend-keys"><span><i class="bil-key-arc" style="background:${flow.arc}"></i>${t('Flujo: grosor según toneladas')}</span>${keysComunes}</div>`;
        return;
    }
    let scaleHtml;
    if (cls.breaks.length) {
        const cells = cls.range.map(c => `<span class="bil-legend-cell" style="background:${c}"></span>`).join('');
        const ticks = cls.breaks.map((b, i) => `<span style="left:${((i + 1) / cls.range.length) * 100}%">${fmt(b)}</span>`).join('');
        scaleHtml = `<div class="bil-legend-bar">${cells}</div><div class="bil-legend-ticks">${ticks}</div>`;
    } else {
        scaleHtml = `<div class="bil-legend-bar"><span class="bil-legend-cell" style="background:${cls.scale(cls.max)}"></span></div>
            <div class="bil-legend-ticks"><span style="left:50%">${fmt(cls.max)}</span></div>`;
    }
    legend.innerHTML = `
        <div class="map-legend-title">${title}</div>
        <div class="bil-legend-sub">${t('Toneladas por socio')}${cls.log ? t(' · escala logarítmica') : ''}</div>
        ${scaleHtml}
        <div class="bil-legend-keys">
            <span><i class="bil-key-arc" style="background:${flow.arc}"></i>${t('Flujo: grosor según toneladas')}</span>
            <span><i class="bil-key-sw" style="background:${SOURCE_FILL};border-color:${SOURCE_STROKE}"></i>${_esc(entityName)}</span>
            <span><i class="bil-key-sw" style="background:${LAND}"></i>${t('Sin desglose (en «Resto»)')}</span>
        </div>`;
}

/* -----------------------------------------------
   Lista lateral: socios del año con su parte del total
   ----------------------------------------------- */
function _updateInfoPanel({ entityName, element, year, sorted, chosen, rest, total, product, selectedPartners, colorOf, notPlaced }) {
    const panel = document.getElementById('bilateral-info');
    if (!panel) return;
    panel.style.display = '';
    panel.classList.add('bil-panel');
    const flow = FLOW[element];
    const productLabel = product ? ` · ${_esc(shortItemLabel(product))}` : '';
    const head = `<div class="bil-panel-head">
        <div class="bilateral-info-title">${flow.dest} · ${_esc(entityName)}${productLabel} · ${year}</div>
        ${_topNHtml(sorted.length, selectedPartners.length)}
    </div>`;

    if (sorted.length === 0) {
        panel.innerHTML = `${head}<div class="bilateral-empty">${t('Sin datos de socios para esta selección en {year}.', { year })}</div>`;
        _bindTopN(panel);
        return;
    }

    const list = selectedPartners.length > 0 ? chosen : sorted.slice(0, _topN);
    const maxVal = list[0]?.[1] || 1;
    const rows = list.map(([p, v], i) => {
        const share = total ? (v / total) * 100 : null;
        const name = partnerLabel(p);
        return `<div class="bil-row" data-partner="${_esc(p)}">
            <span class="bil-row-n">${i + 1}</span>
            <span class="bil-row-name" title="${_esc(name)}">${_esc(name)}${notPlaced.includes(p) ? `<sup title="${t('Sin lugar en el mapa base')}">*</sup>` : ''}</span>
            <span class="bil-row-bar"><i style="width:${Math.max(2, (v / maxVal) * 100)}%;background:${colorOf(v)}"></i></span>
            <span class="bil-row-val">${fmt(v)} t</span>
            <span class="bil-row-pct">${share != null ? _fmtPct(share) : ''}</span>
        </div>`;
    }).join('');
    const restRow = rest != null
        ? `<div class="bil-row bil-row--rest">
            <span class="bil-row-n"></span>
            <span class="bil-row-name" title="${t('Socios que la base no desglosa')}">${t('Resto')}</span>
            <span class="bil-row-bar"></span>
            <span class="bil-row-val">${fmt(rest)} t</span>
            <span class="bil-row-pct">${total ? _fmtPct((rest / total) * 100) : ''}</span>
        </div>` : '';
    const foot = total
        ? `<div class="bil-panel-foot">${t('% = socio / total del año ({n} t). Cálculo del visor.', { n: fmt(total) })}${notPlaced.length ? ' ' + t('* Sin lugar en el mapa base.') : ''}</div>`
        : '';
    panel.innerHTML = head + rows + restRow + foot;
    _bindTopN(panel);
    panel.querySelectorAll('.bil-row[data-partner]').forEach(row => {
        row.addEventListener('mouseenter', () => _focusPartner(row.getAttribute('data-partner')));
        row.addEventListener('mouseleave', () => _focusPartner(null));
    });
}

/* Socios 5 | 10: solo si hay mas de 5 socios con dato y no se han elegido socios a mano (si no, no cambia nada). */
function _topNHtml(nPartners, nSelected) {
    if (nSelected > 0 || nPartners <= 5) return '';
    return `<div class="bil-topn" role="group" aria-label="${t('Socios en el mapa')}">
        <button type="button" class="bil-topn-b${_topN === 5 ? ' active' : ''}" data-n="5">5</button>
        <button type="button" class="bil-topn-b${_topN === 10 ? ' active' : ''}" data-n="10">10</button>
    </div>`;
}

function _bindTopN(panel) {
    panel.querySelectorAll('.bil-topn-b').forEach(btn => {
        btn.addEventListener('click', () => {
            const n = parseInt(btn.dataset.n, 10);
            if (n === _topN) return;
            _topN = n;
            updateBilateralView();
        });
    });
}

/* -----------------------------------------------
   Exports
   ----------------------------------------------- */
export { _loadWorld as loadWorldTopo };
