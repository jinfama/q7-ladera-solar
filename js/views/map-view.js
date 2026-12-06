/* map-view.js - Choropleth map of Latin America */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { SEQ_COLORS, fmt, fmtUnit, COUNTRIES, REGIONS, ensureNoDataPattern, shortItemLabel } from '../utils.js?v=20260908b';
import { showTooltip, hideTooltip } from '../components/tooltip.js?v=20260908b';
import { provHTML } from '../components/procedencia.js?v=20261201p';
import { t } from '../i18n.js';
import { htmlPicto } from '../pictos/latam.js';

/* Las unidades de metadata.json vienen en español: se traducen donde se pintan (el resto es igual en los dos idiomas) */
const _UNIDADES_ES = new Set(['toneladas', 'hectáreas', 'cabezas']);
const uShow = u => (_UNIDADES_ES.has(u) ? t(u) : u);

let _svg, _g, _projection, _path, _colorFn;
let _svg1, _g1, _svg2, _g2, _zoom, _yearOverride, _yearLabelId = 'map-year';
let _width = 0, _height = 0;
let _features = [];
let _ro;
let _lastGeoLevel = 'country';  // track to detect subnational transitions
let _resettingZoom = false;

function _showMapLoading(msg) {
    const c = document.getElementById('map-container');
    if (!c) return;
    let el = c.querySelector('.map-loading');
    if (!el) {
        el = document.createElement('div');
        el.className = 'map-loading';
        c.appendChild(el);
    }
    el.textContent = msg || t('Cargando…');
    el.style.display = '';
}
function _hideMapLoading() {
    const el = document.querySelector('#map-container .map-loading');
    if (el) el.style.display = 'none';
}

export function initMapView() {
    _svg1 = d3.select('#map-svg');
    _noData1 = ensureNoDataPattern(_svg1, 'latam-nodata-a');
    _g1 = _svg1.append('g');
    
    _svg2 = d3.select('#map-svg-2');
    _noData2 = ensureNoDataPattern(_svg2, 'latam-nodata-b');
    _g2 = _svg2.append('g');

    _zoom = d3.zoom()
        .scaleExtent([0.5, 8])
        .on('zoom', (e) => {
            if (_resettingZoom) return;
            _g1.attr('transform', e.transform);
            _g2.attr('transform', e.transform);
        });
        
    _svg1.call(_zoom);
    _svg2.call(_zoom);

    document.getElementById('btn-close-compare')?.addEventListener('click', () => {
        State.set('compareMode', false);
        document.getElementById('map-container-2').style.display = 'none';
        _resize();
        updateMapView();
    });

    let _roTimer;
    const container = document.getElementById('panel-map');
    _ro = new ResizeObserver(() => {
        clearTimeout(_roTimer);
        _roTimer = setTimeout(() => { _resize(); updateMapView(); }, 100);
    });
    _ro.observe(container);
}

function _resize() {
    const container = document.getElementById('map-container');
    if (!container) return;
    _width = container.clientWidth;
    _height = container.clientHeight;

    if (_svg1) _svg1.attr('viewBox', `0 0 ${_width} ${_height}`);
    if (_svg2) _svg2.attr('viewBox', `0 0 ${_width} ${_height}`);

    // Use fitExtent to auto-fit all of Latin America in the viewport
    const geo = DataLoader.getGeo();
    if (geo) {
        const mobile = window.innerWidth <= 760;
        const padX = mobile ? 28 : 20;
        const padTop = mobile ? 16 : 20;
        const padBottom = mobile ? 46 : 20;
        _projection = d3.geoMercator()
            .fitExtent([[padX, padTop], [_width - padX, _height - padBottom]], geo);
    } else {
        // Fallback before geo is loaded
        _projection = d3.geoMercator()
            .center([-72, -12])
            .scale(Math.min(_width, _height) * 0.42)
            .translate([_width / 2, _height / 2]);
    }

    _path = d3.geoPath(_projection);
    _resetZoomTransform();
}

function _resetZoomTransform() {
    if (!_zoom || !_svg1 || !_svg2) return;
    _resettingZoom = true;
    _g1.attr('transform', null);
    _g2.attr('transform', null);
    _svg1.call(_zoom.transform, d3.zoomIdentity);
    _svg2.call(_zoom.transform, d3.zoomIdentity);
    _resettingZoom = false;
}


/* Sin dato: trama de puntos del SVG que se esté pintando; el borde, cal sombreada. */
let _noData1 = '#ece3d2', _noData2 = '#ece3d2';
const NO_DATA_STROKE = '#d9cbb0';
const BG_FILL = '#e9e0cf';    // países fuera del atlas: cal desvaída
const BG_STROKE = '#d9cbb0';
function _noData() { return _g === _g2 ? _noData2 : _noData1; }

export function updateMapView() {
    if (State.get('activeView') !== 'map') return;
    
    const compare = State.get('compareMode');
    const c2 = document.getElementById('map-container-2');
    if (c2) c2.style.display = compare ? '' : 'none';

    // Resize to account for showing/hiding second pane
    _resize();

    if (compare) {
        const startYear = State.get('startYear');
        const currentYear = State.get('currentYear');
        const leftYear = Math.min(startYear, currentYear);
        const rightYear = Math.max(startYear, currentYear);

        // In compare mode the older year is always on the left.
        _svg = _svg1; _g = _g1; _yearOverride = leftYear; _yearLabelId = 'map-year';
        _doUpdate();

        _svg = _svg2; _g = _g2; _yearOverride = rightYear; _yearLabelId = 'map-year-2';
        _doUpdate();
    } else {
        _svg = _svg1; _g = _g1; _yearOverride = null; _yearLabelId = 'map-year';
        _doUpdate();
    }

    _svg = _svg1; _g = _g1; _yearOverride = null; _yearLabelId = 'map-year';
}

function _doUpdate() {

    if (!_svg || !_width) {
        _resize();
        if (!_width) {
            console.log('[MAP] No width yet, skipping render. svg:', !!_svg);
            return;
        }
    }

    const geoLevel = State.get('geoLevel');

    if (geoLevel === 'subnational') {
        _renderSubnational();
    } else if (geoLevel === 'region') {
        _renderRegionLevel();
    } else {
        // Country level: always a choropleth of all 19 LATAM countries.
        // (The previous "no selection ? render LATAM as a single block" path
        // confused users who picked "Países" expecting to see countries coloured.)
        _renderCountryLevel();
    }
}

/* Representación del mapa (Juan, 1-dic-2026: «que no solo hubiera coropletas sino también bolas… algo más cool»; y
   3-dic-2026: «por defecto burbujas, segundo otra cosa chula y moderna, no picos, y luego coropletas»):
   - burbujas (por defecto): un círculo por país en su sitio, área proporcional a la cifra;
   - cartograma (Dorling): un círculo por país, empujado lo justo para no pisar a los vecinos, con el nombre y la cifra
     dentro si caben (los picos se quitaron);
   - coropletas: cada país del color de su cifra.
   En todos los indicadores (Juan, 3-dic-2026), por país y por región; en el nivel subnacional, coropletas. La escala de tamaño es la del año que se ve, como
   la del color, y la clave de la leyenda dice cuánto vale cada tamaño. Sin dato: sin símbolo (el país lleva la trama de
   «sin dato»), nunca un símbolo de tamaño cero. */
const PAPER_FILL = '#f4ecdc';
const PAPER_STROKE = '#dccdb2';
const MODOS_MAPA = ['bubbles', 'dorling', 'choropleth'];
export function mapModeActivo() {
    let m = State.get('mapMode') || 'bubbles';
    if (!MODOS_MAPA.includes(m)) m = 'bubbles';   // enlaces viejos con «picos»
    const lvl = State.get('geoLevel');
    if (m === 'choropleth' || (lvl !== 'country' && lvl !== 'region')) return 'choropleth';
    return mapSymbolsOk() ? m : 'choropleth';
}
export function mapSymbolsOk() {
    // Juan (3-dic-2026): «quiero ese cambio en todos los indicadores»: burbujas y cartograma también en rendimientos,
    // índices y porcentajes (el área del círculo es la cifra del país; con signo negativo, el color lo dice).
    return true;
}

function _centro(feature) {
    // centro del polígono mayor (no el centroide de todo: Ecuador con Galápagos, Chile con Pascua)
    const g = feature.geometry;
    if (g && g.type === 'MultiPolygon') {
        let best = null, area = -1;
        for (const coords of g.coordinates) {
            const f = { type: 'Feature', geometry: { type: 'Polygon', coordinates: coords } };
            const a = _path.area(f);
            if (a > area) { area = a; best = f; }
        }
        if (best) return _path.centroid(best);
    }
    return _path.centroid(feature);
}

function _neutralizaRelleno(sel) {
    sel.filter(d => !d.properties._background)
        .attr('fill', d => (d.properties._value == null ? _noData() : PAPER_FILL))
        .attr('stroke', PAPER_STROKE);
}

function _drawSymbols(items, year, colorDomain, hasDiverging) {
    const mode = mapModeActivo();
    // la tarjeta del total flota sobre el mapa: con símbolos, sin fondo, para no tapar el mayor (Brasil)
    document.getElementById('map-container')?.classList.toggle('map--sym', mode !== 'choropleth');
    let layer = _g.select('.sym-layer');
    if (mode === 'choropleth') { layer.remove(); _claveSym = ''; return; }
    if (layer.empty()) layer = _g.append('g').attr('class', 'sym-layer');
    else layer.raise();
    // escala del año que se ve, como el color (la clave dice cuánto vale cada tamaño ese año)
    const maxAbs = d3.max(items, d => (d.value == null ? 0 : Math.abs(d.value))) || 1;
    const k = Math.min(_width, _height);
    const dorling = mode === 'dorling';
    const rScale = d3.scaleSqrt().domain([0, maxAbs]).range([0, k * (dorling ? 0.105 : 0.075)]);
    // balanza: dos colores fijos por signo (la escala divergente es de todos los años y en los primeros sale pálida)
    const SIGNO = { mas: '#c4792f', menos: '#3e7380' };
    const color = v => (hasDiverging ? (v >= 0 ? SIGNO.mas : SIGNO.menos) : (v > 0 ? _colorFn(v) : '#cfc4b2'));
    const datos = items.filter(d => d.value != null && d.value !== 0)
        .map(d => ({ ...d, r: Math.max(dorling ? 3 : 2.2, rScale(Math.abs(d.value))) }))
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));   // grandes debajo, pequeños encima
    if (dorling) {
        // cartograma: cada círculo, atraído a su país y empujado lo justo para no solaparse (posición del año)
        const nodos = datos.map(d => ({ d, x: d.xy[0], y: d.xy[1], x0: d.xy[0], y0: d.xy[1] }));
        const sim = d3.forceSimulation(nodos)
            .force('x', d3.forceX(n => n.x0).strength(0.22))
            .force('y', d3.forceY(n => n.y0).strength(0.22))
            .force('c', d3.forceCollide(n => n.d.r + 1.5).strength(0.95).iterations(3))
            .stop();
        for (let i = 0; i < 160; i++) sim.tick();
        nodos.forEach(n => { n.d.pos = [n.x, n.y]; });
    } else {
        datos.forEach(d => { d.pos = d.xy; });
    }
    const T = d3.transition().duration(State.get('isPlaying') ? 0 : 450).ease(d3.easeCubicOut);
    layer.attr('data-mode', mode);
    if (layer.attr('data-last') !== mode) { layer.selectAll('*').remove(); layer.attr('data-last', mode); }

    const sel = layer.selectAll('g.sym').data(datos, d => d.code);
    sel.exit().transition(T).style('opacity', 0).remove();
    const ent = sel.enter().append('g').attr('class', 'sym')
        .attr('transform', d => `translate(${d.pos[0]},${d.pos[1]})`)
        .style('cursor', 'pointer');
    ent.append('circle').attr('r', 0).attr('class', 'sym-bola');
    if (dorling) {
        const tx = ent.append('text').attr('class', 'sym-et').attr('text-anchor', 'middle');
        tx.append('tspan').attr('class', 'sym-et__n').attr('x', 0);
        tx.append('tspan').attr('class', 'sym-et__v').attr('x', 0);
    }
    const all = ent.merge(sel);
    all.order();
    // el puntero se engancha en cada pintado: si no, guardaría el año en que se creó el símbolo
    all.on('click', (e, d) => State.toggleCountry(d.code))
        .on('mouseenter', (e, d) => _mapTooltip(e, d.name, d.value, year, d.code, d.level))
        .on('mousemove', e => showTooltip(e))
        .on('mouseleave', () => hideTooltip());
    all.transition(T).attr('transform', d => `translate(${d.pos[0]},${d.pos[1]})`);
    const sele = new Set(State.get('selectedCountries') || []);
    all.select('circle').transition(T)
        .attr('r', d => d.r)
        .attr('fill', d => color(d.value))
        .attr('fill-opacity', dorling ? 0.92 : 0.82)
        .attr('stroke', d => (sele.has(d.code) ? 'var(--c-accent)' : dorling ? '#fffaf1' : d3.color(color(d.value)).darker(0.9)))
        .attr('stroke-width', d => (sele.has(d.code) ? 2.4 : dorling ? 1.4 : 1));
    if (dorling) {
        // nombre y cifra dentro del círculo si caben; texto claro sobre colores oscuros
        const claro = v => { const c = d3.hsl(color(v)); return c.l < 0.55; };
        all.select('text.sym-et')
            .attr('fill', d => (claro(d.value) ? '#fffaf1' : '#1e1812'))
            .style('display', d => (d.r >= 15 ? null : 'none'))
            .attr('font-size', d => Math.min(13, Math.max(8.5, d.r * 0.36)));
        all.select('.sym-et__n').attr('dy', d => (d.r >= 24 ? '-0.15em' : '0.35em'))
            .text(d => { const n = String(d.name || d.code); return d.r >= 30 || n.length <= 8 ? n : (d.code || n.slice(0, 3)); });
        all.select('.sym-et__v').attr('dy', '1.15em').style('display', d => (d.r >= 24 ? null : 'none'))
            .text(d => fmt(d.value));
    }
    _symKey(mode, maxAbs, rScale, hasDiverging);
}

// Clave de tamaño, dentro de la caja de leyenda del mapa (fuera de la maqueta: no tapa ningún país)
let _claveSym = '';
function _symKey(mode, maxAbs, rScale, signo = false) {
    const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; };
    const a = nice(maxAbs * 0.8), b = nice(maxAbs * 0.15);
    const u = uShow(_getUnit() || '');
    const ra = rScale(a), rb = rScale(b), cx = ra + 1, base = 2 * ra + 1;
    const W = 2 * ra + 2, H = 2 * ra + 2;
    const svg = [[a, ra], [b, rb]].map(([v, r]) => `<circle cx="${cx}" cy="${base - r}" r="${r}" class="sym-key__c"/>`).join('');
    const lab = [[a, ra], [b, rb]].map(([v, r]) => `<span style="top:${base - 2 * r - 7}px">${fmt(v)} ${u}</span>`).join('');
    _claveSym = `<div class="sym-key"><p class="sym-key__t">${mode === 'dorling' ? t('Área de cada círculo') : t('Área de cada burbuja')}</p><div class="sym-key__f"><svg width="${W}" height="${H}" aria-hidden="true">${svg}</svg><div class="sym-key__v">${lab}</div></div>${signo ? _signoHTML() : ''}</div>`;
}
function _signoHTML() {
    return `<p class="sym-key__s"><i style="background:#c4792f"></i>${t('exporta más de lo que importa')}<i style="background:#3e7380"></i>${t('importa más')}</p>`;
}
function _pintaClaveSym() {
    const legend = document.getElementById('map-legend');
    if (!legend) return;
    legend.querySelector('.sym-key')?.remove();
    const sym = _claveSym && mapModeActivo() !== 'choropleth';
    if (sym) legend.insertAdjacentHTML('beforeend', _claveSym);
    // con símbolos en la balanza el color es solo el signo (lo dice la clave): fuera la barra divergente
    legend.classList.toggle('map-legend--signo', !!sym && _claveSym.includes('sym-key__s'));
}

function _renderCountryLevel() {
    const geo = DataLoader.getGeo();
    if (!geo) { console.warn('[MAP] No GeoJSON available'); return; }
    _hideMapLoading();

    // Force legend cache invalidation on every render
    _cachedLegendKey = '';

    // If switching back from other level, clear old elements and reset projection
    if (_lastGeoLevel === 'subnational') {
        _g.selectAll('.subnational-base').remove();
        _g.selectAll('.admin1-path').remove();
        _g.selectAll('.quality-path').remove();
        _g.selectAll('.admin1-border-mesh').remove();
        _g.selectAll('.admin1-outline-mesh').remove();
        _svg.call(_zoom.transform, d3.zoomIdentity);
        _resize();
    }
    if (_lastGeoLevel === 'region') _g.selectAll('.region-path').remove();
    if (_lastGeoLevel === 'latam') _g.selectAll('.latam-path').remove();
    _lastGeoLevel = 'country';

    _features = geo.features;
    const year = _yearOverride !== null ? _yearOverride : State.get('currentYear');
    const indicator = _getDataField();
    const selected = State.get('selectedCountries');
    const scaleType = State.get('scaleType');

    // Rebuild projection if needed (first time geo is available)
    if (!_path || !_projection) _resize();

    // Get values for color scale (country level only - region level uses _renderRegionLevel)
    // Clone feature properties per render so compare mode tooltips do not share
    // mutable `_value` state between the current-year map and start-year map.
    const values = [];
    const renderFeatures = _features.map(f => {
        const props = f.properties || {};
        let val = null;
        if (!props._background) {
            val = DataLoader.getValue(props.iso3, year, indicator, 'country');
        }
        if (val != null && val !== 0) values.push(val);
        return {
            ...f,
            properties: {
                ...props,
                _value: val,
            },
        };
    });

    const colorDomain = _getGlobalMinMaxCached(indicator, 'country');
    _colorFn = _buildColorScale(values, scaleType, colorDomain);
    // Check if we have a diverging scale (negative values present)
    const _hasDiverging = colorDomain.gMin < 0 && colorDomain.gMax > 0;

    // --- Draw country fills (no per-path stroke - borders come from mesh) ---
    // Remove and redraw to guarantee fill/stroke always reflect current indicator
    _g.selectAll('.country-path').remove();

    _g.selectAll('.country-path')
        .data(renderFeatures, d => d.properties.iso3)
        .enter()
        .append('path')
        .attr('class', 'country-path')
        .attr('d', _path)
        .attr('fill', d => {
            if (d.properties._background) return BG_FILL; // gray for non-LATAM countries
            const val = d.properties._value;
            if (val == null) return _noData();
            if (_hasDiverging) return _colorFn(val);
            return val > 0 ? _colorFn(val) : _noData();
        })
        .attr('stroke', d => {
            if (d.properties._background) return BG_STROKE;
            const val = d.properties._value;
            if (val == null) return NO_DATA_STROKE;
            if (_hasDiverging) return _colorFn(val);
            return val > 0 ? _colorFn(val) : NO_DATA_STROKE;
        })
        .attr('stroke-width', 1.5)
        .attr('stroke-linejoin', 'round')
        .classed('selected', d => !d.properties._background && selected.includes(d.properties.iso3))
        .style('cursor', d => d.properties._background ? 'default' : 'pointer')
        .on('click', (event, d) => {
            if (d.properties._background) return;
            State.toggleCountry(d.properties.iso3);
        })
        .on('mouseenter', (event, d) => {
            if (d.properties._background) return;
            _mapTooltip(event, d.properties.name, d.properties._value, year, d.properties.iso3, 'country');
        })
        .on('mousemove', (event) => showTooltip(event))
        .on('mouseleave', () => hideTooltip());

    // --- Shared borders via topojson.mesh() - clean lines, no gaps ---
    const topo = DataLoader.getTopo();
    if (topo) {
        const borders = topojson.mesh(topo, topo.objects.countries,
            (a, b) => a !== b);

        _g.selectAll('.border-mesh').remove();
        _g.append('path')
            .datum(borders)
            .attr('class', 'border-mesh')
            .attr('d', _path)
            .attr('fill', 'none')
            .attr('stroke', 'rgba(107,72,40,0.25)')
            .attr('stroke-width', 0.5)
            .attr('stroke-linejoin', 'round')
            .attr('pointer-events', 'none');

        const outline = topojson.mesh(topo, topo.objects.countries,
            (a, b) => a === b);
        _g.selectAll('.outline-mesh').remove();
        _g.append('path')
            .datum(outline)
            .attr('class', 'outline-mesh')
            .attr('d', _path)
            .attr('fill', 'none')
            .attr('stroke', 'rgba(107,72,40,0.15)')
            .attr('stroke-width', 0.3)
            .attr('stroke-linejoin', 'round')
            .attr('pointer-events', 'none');
    }

    // --- Selection highlights (drawn on top) ---
    const selData = renderFeatures.filter(f => selected.includes(f.properties.iso3));
    const selPaths = _g.selectAll('.country-selection')
        .data(selData, d => d.properties.iso3);

    selPaths.enter()
        .append('path')
        .attr('class', 'country-selection')
        .merge(selPaths)
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', 'var(--c-accent)')
        .attr('stroke-width', 2)
        .attr('pointer-events', 'none');

    selPaths.exit().remove();

    _drawQualityLayer(renderFeatures.filter(f => !f.properties._background), year, indicator,
        f => f.properties.iso3, 'country');

    if (mapModeActivo() !== 'choropleth') _neutralizaRelleno(_g.selectAll('.country-path'));
    _drawSymbols(renderFeatures.filter(f => !f.properties._background).map(f => ({
        code: f.properties.iso3, name: f.properties.name, value: f.properties._value, level: 'country', xy: _centro(f),
    })), year, colorDomain, _hasDiverging);

    document.getElementById(_yearLabelId).textContent = year;
    _updateLegend(values);
    _pintaClaveSym();
}

/* Calidad del dato (como en Andalucia): trama densa = estimada, trama clara = en parte estimada,
   nada = cifra de fuente. Sale de las series <campo>_est que publica la base (0-100); el visor no
   calcula ninguna. Solo se pinta con el interruptor encendido; el puntero la dice siempre. */
function _ensureQualityPatterns() {
    const defs = _svg.select('defs').empty() ? _svg.insert('defs', ':first-child') : _svg.select('defs');
    if (defs.select('#q-est').empty()) {
        const mk = (id, gap, w, op) => {
            const p = defs.append('pattern').attr('id', id).attr('patternUnits', 'userSpaceOnUse')
                .attr('width', gap).attr('height', gap).attr('patternTransform', 'rotate(45)');
            p.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', gap)
                .attr('stroke', '#fffcf6').attr('stroke-width', w).attr('stroke-opacity', op);
        };
        mk('q-est', 4, 1.6, 0.85);
        mk('q-parcial', 8, 1.2, 0.7);
    }
}

function _drawQualityLayer(features, year, indicator, codeOf, geoLevel) {
    _g.selectAll('.quality-path').remove();
    if (!State.get('showQuality') || typeof DataLoader.getEstShare !== 'function') return;
    _ensureQualityPatterns();
    const marked = features.map(f => {
        const v = f.properties._value;
        if (v == null || v === 0) return null;
        const e = DataLoader.getEstShare(codeOf(f), year, indicator, geoLevel);
        if (e == null || e < 5) return null;
        return { f, e };
    }).filter(Boolean);
    _g.selectAll('.quality-path').data(marked).enter().append('path')
        .attr('class', 'quality-path')
        .attr('d', d => _path(d.f))
        .attr('fill', d => (d.e >= 95 ? 'url(#q-est)' : 'url(#q-parcial)'))
        .attr('pointer-events', 'none');
}

export function qualityLabel(e) {
    if (e == null) return '';
    if (e < 5) return t('Cifra de fuente');
    if (e >= 95) return t('Cifra estimada');
    return t('Estimada en un {n} %', { n: Math.round(e) });
}

function _renderLatamLevel() {
    const topo = DataLoader.getTopo();
    const geo = DataLoader.getGeo();
    if (!topo || !geo) { console.warn('[MAP] No topo/geo for LATAM render'); return; }

    _cachedLegendKey = '';

    if (_lastGeoLevel === 'subnational') {
        _g.selectAll('.subnational-base').remove();
        _g.selectAll('.admin1-path').remove();
        _g.selectAll('.quality-path').remove();
        _g.selectAll('.admin1-border-mesh').remove();
        _g.selectAll('.admin1-outline-mesh').remove();
        _svg.call(_zoom.transform, d3.zoomIdentity);
        _resize();
    }
    if (_lastGeoLevel === 'region') {
        _g.selectAll('.region-path').remove();
    }
    _lastGeoLevel = 'latam';

    if (!_path || !_projection) _resize();

    const year = _yearOverride !== null ? _yearOverride : State.get('currentYear');
    const indicator = _getDataField();

    // Merge ALL LATAM countries into one shape
    const latamIso3 = new Set(Object.keys(COUNTRIES));
    const latamGeoms = topo.objects.countries.geometries.filter(g =>
        latamIso3.has(g.properties?.iso3)
    );
    const mergedLatam = topojson.merge(topo, latamGeoms);
    const val = DataLoader.getValue('latin_america', year, indicator, 'region');

    const bgFeatures = geo.features.filter(f => f.properties._background);

    // Color: use a single warm tone for the aggregate
    const fillColor = val != null && val > 0 ? '#d39a2c' : _noData();

    // Clear previous elements
    _g.selectAll('.country-path').remove();
    _g.selectAll('.region-path').remove();
    _g.selectAll('.latam-path').remove();
    _g.selectAll('.border-mesh').remove();
    _g.selectAll('.outline-mesh').remove();
    _g.selectAll('.country-selection').remove();

    // Background countries
    _g.selectAll('.country-path')
        .data(bgFeatures, d => d.properties.iso3 || d.properties.name)
        .enter()
        .append('path')
        .attr('class', 'country-path')
        .attr('d', _path)
        .attr('fill', BG_FILL)
        .attr('stroke', BG_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-linejoin', 'round')
        .style('cursor', 'default');

    // Single LATAM shape
    const latamFeature = { type: 'Feature', geometry: mergedLatam, properties: { _value: val } };
    _g.append('path')
        .datum(latamFeature)
        .attr('class', 'latam-path')
        .attr('d', _path)
        .attr('fill', fillColor)
        .attr('stroke', fillColor)
        .attr('stroke-width', 1.5)
        .attr('stroke-linejoin', 'round')
        .style('cursor', 'default')
        .on('mouseenter', (event) => _mapTooltip(event, t('América Latina'), val, year, 'latin_america', 'region'))
        .on('mousemove', (event) => showTooltip(event))
        .on('mouseleave', () => hideTooltip());

    // Outer outline
    const outline = topojson.mesh(topo, topo.objects.countries, (a, b) => a === b);
    _g.append('path')
        .datum(outline)
        .attr('class', 'outline-mesh')
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', 'rgba(107,72,40,0.2)')
        .attr('stroke-width', 0.4)
        .attr('stroke-linejoin', 'round')
        .attr('pointer-events', 'none');

    document.getElementById(_yearLabelId).textContent = year;

    // Simple legend for single value
    const legend = document.getElementById('map-legend');
    if (legend) {
        const unit = _getUnit();
        const indicatorLabel = _getActiveIndicatorLabel();
        legend.innerHTML = `
            <div class="map-legend-title">${indicatorLabel} (${uShow(unit)})</div>
            <div style="font-size:18px;font-weight:700;color:#6b5b49;margin-top:4px">${fmtUnit(val, unit)}</div>
            <div style="font-size:10px;color:#8a7a66;margin-top:2px">${t('América Latina')} - ${year}</div>
        `;
    }
}

function _renderRegionLevel() {
    const topo = DataLoader.getTopo();
    const geo = DataLoader.getGeo();
    if (!topo || !geo) { console.warn('[MAP] No topo/geo for region render'); return; }

    // Force legend cache invalidation
    _cachedLegendKey = '';

    // If switching back from other level, clear old elements
    if (_lastGeoLevel === 'subnational') {
        _g.selectAll('.subnational-base').remove();
        _g.selectAll('.admin1-path').remove();
        _g.selectAll('.quality-path').remove();
        _g.selectAll('.admin1-border-mesh').remove();
        _g.selectAll('.admin1-outline-mesh').remove();
        _svg.call(_zoom.transform, d3.zoomIdentity);
        _resize();
    }
    if (_lastGeoLevel === 'latam') _g.selectAll('.latam-path').remove();
    _lastGeoLevel = 'region';

    if (!_path || !_projection) _resize();

    const year = _yearOverride !== null ? _yearOverride : State.get('currentYear');
    const indicator = _getDataField();
    const selected = State.get('selectedCountries');
    const scaleType = State.get('scaleType');

    // Build merged region features using topojson.merge
    const topoGeometries = topo.objects.countries.geometries;
    const regionFeatures = [];
    const values = [];

    for (const [regionId, regionInfo] of Object.entries(REGIONS)) {
        const regionIso3Set = new Set(regionInfo.countries);
        const regionGeoms = topoGeometries.filter(g =>
            regionIso3Set.has(g.properties?.iso3)
        );

        if (regionGeoms.length === 0) continue;

        // Merge all country geometries in this region into one shape
        const merged = topojson.merge(topo, regionGeoms);

        // Get region data value
        const val = DataLoader.getValue(regionId, year, indicator, 'region');

        regionFeatures.push({
            type: 'Feature',
            geometry: merged,
            properties: {
                regionId,
                label: regionInfo.label,
                countries: regionInfo.countries,
                _value: val,
            }
        });

        if (val != null && val !== 0) values.push(val);
    }

    // Also draw background countries (non-LATAM)
    const bgFeatures = geo.features.filter(f => f.properties._background);

    const colorDomain = _getGlobalMinMaxCached(indicator, 'region');
    _colorFn = _buildColorScale(values, scaleType, colorDomain);
    const _hasDiverging = colorDomain.gMin < 0 && colorDomain.gMax > 0;

    // Clear previous elements
    _g.selectAll('.country-path').remove();
    _g.selectAll('.region-path').remove();
    _g.selectAll('.border-mesh').remove();
    _g.selectAll('.outline-mesh').remove();
    _g.selectAll('.country-selection').remove();

    // Draw background countries
    _g.selectAll('.country-path')
        .data(bgFeatures, d => d.properties.iso3 || d.properties.name)
        .enter()
        .append('path')
        .attr('class', 'country-path')
        .attr('d', _path)
        .attr('fill', BG_FILL)
        .attr('stroke', BG_STROKE)
        .attr('stroke-width', 1.5)
        .attr('stroke-linejoin', 'round')
        .style('cursor', 'default');

    // Draw merged region shapes
    _g.selectAll('.region-path')
        .data(regionFeatures, d => d.properties.regionId)
        .enter()
        .append('path')
        .attr('class', 'region-path')
        .attr('d', _path)
        .attr('fill', d => {
            const val = d.properties._value;
            if (val == null) return _noData();
            if (_hasDiverging) return _colorFn(val);
            return val > 0 ? _colorFn(val) : _noData();
        })
        .attr('stroke', d => {
            const val = d.properties._value;
            if (val == null) return NO_DATA_STROKE;
            if (_hasDiverging) return _colorFn(val);
            return val > 0 ? _colorFn(val) : NO_DATA_STROKE;
        })
        .attr('stroke-width', 1.5)
        .attr('stroke-linejoin', 'round')
        .classed('selected', d => selected.includes(d.properties.regionId))
        .style('cursor', 'pointer')
        .on('click', (event, d) => {
            State.toggleCountry(d.properties.regionId);
        })
        .on('mouseenter', (event, d) => _mapTooltip(event, d.properties.label, d.properties._value, year, d.properties.regionId, 'region'))
        .on('mousemove', (event) => showTooltip(event))
        .on('mouseleave', () => hideTooltip());

    // Region borders (between regions)
    // Use topojson.mesh with a filter that checks if two adjacent geometries
    // belong to different regions
    const regionOfGeo = {};
    for (const [regionId, regionInfo] of Object.entries(REGIONS)) {
        for (const iso3 of regionInfo.countries) {
            regionOfGeo[iso3] = regionId;
        }
    }

    const regionBorders = topojson.mesh(topo, topo.objects.countries,
        (a, b) => a !== b && regionOfGeo[a.properties?.iso3] !== regionOfGeo[b.properties?.iso3]);

    _g.append('path')
        .datum(regionBorders)
        .attr('class', 'border-mesh')
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', 'rgba(107,72,40,0.35)')
        .attr('stroke-width', 1)
        .attr('stroke-linejoin', 'round')
        .attr('pointer-events', 'none');

    // Outer outline
    const outline = topojson.mesh(topo, topo.objects.countries,
        (a, b) => a === b);
    _g.append('path')
        .datum(outline)
        .attr('class', 'outline-mesh')
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', 'rgba(107,72,40,0.15)')
        .attr('stroke-width', 0.3)
        .attr('stroke-linejoin', 'round')
        .attr('pointer-events', 'none');

    // Selection highlights
    const selRegions = regionFeatures.filter(f => selected.includes(f.properties.regionId));
    _g.selectAll('.country-selection')
        .data(selRegions, d => d.properties.regionId)
        .enter()
        .append('path')
        .attr('class', 'country-selection')
        .attr('d', _path)
        .attr('fill', 'none')
        .attr('stroke', 'var(--c-accent)')
        .attr('stroke-width', 2)
        .attr('pointer-events', 'none');

    if (mapModeActivo() !== 'choropleth') _neutralizaRelleno(_g.selectAll('.region-path'));
    _drawSymbols(regionFeatures.map(f => ({
        code: f.properties.regionId, name: f.properties.label, value: f.properties._value, level: 'region', xy: _centro(f),
    })), year, colorDomain, _hasDiverging);

    document.getElementById(_yearLabelId).textContent = year;
    _updateLegend(values);
    _pintaClaveSym();
}

function _renderSubnational() {
    _g.selectAll('.sym-layer').remove();
    _claveSym = '';
    if (!DataLoader.isSubnationalLoaded()) {
        // Clear stale country paths so user doesn't see old data
        _g.selectAll('.country-path').remove();
        _g.selectAll('.subnational-base').remove();
        _g.selectAll('.border-mesh').remove();
        _g.selectAll('.outline-mesh').remove();
        _g.selectAll('.country-selection').remove();
        _showMapLoading(t('Cargando datos subnacionales-'));
        return;
    }
    _hideMapLoading();

    _lastGeoLevel = 'subnational';
    _cachedLegendKey = ''; // Force legend refresh

    // Clear country-level elements and reset zoom
    _svg.call(_zoom.transform, d3.zoomIdentity);
    _g.selectAll('.country-path').remove();
    _g.selectAll('.subnational-base').remove();
    _g.selectAll('.border-mesh').remove();
    _g.selectAll('.outline-mesh').remove();
    _g.selectAll('.country-selection').remove();

    const year = _yearOverride !== null ? _yearOverride : State.get('currentYear');
    const indicator = _getDataField();
    const selected = State.get('selectedCountries');
    const scaleType = State.get('scaleType');
    const unit = _getUnit();

    // Determine which countries can actually be drawn at admin1 level for
    // this indicator. If data or geometry are missing, draw the national
    // value instead so countries never disappear.
    const subCountries = DataLoader.getSubnationalCountries(indicator);
    const allSubGeo = DataLoader.getSubnationalGeo(null);
    const topoCountries = new Set((allSubGeo?.features || []).map(f => f.properties.iso3));
    const drawableSubCountries = new Set(subCountries.filter(iso3 => topoCountries.has(iso3)));
    const selectedIso = selected.length > 0 ? selected[0] : null;
    const activeIso = selectedIso && drawableSubCountries.has(selectedIso) ? selectedIso : null;
    const selectedNationalOnly = selectedIso && !activeIso ? selectedIso : null;

    // Get admin1 geo features. With no selected country, show all available
    // subnational units; with a selected drawable country, show that country
    // in detail and leave the rest as national fallback.
    const adminFeatures = (allSubGeo?.features || []).filter(f => {
        const iso3 = f.properties.iso3;
        if (!drawableSubCountries.has(iso3)) return false;
        if (activeIso) return iso3 === activeIso;
        if (selectedNationalOnly) return false;
        return true;
    });
    const subGeo = { type: 'FeatureCollection', features: adminFeatures };
    const adminFeatureCountries = new Set(adminFeatures.map(f => f.properties.iso3));
    console.log('[MAP-SUB] activeIso:', activeIso, 'features:', adminFeatures.length);

    // Get country-level GeoJSON for countries WITHOUT drawn admin1 data
    const countryGeo = DataLoader.getGeo();
    const nonSubFeatures = countryGeo
        ? countryGeo.features.filter(f => {
            const iso3 = f.properties.iso3;
            if (activeIso) return false;
            if (selectedNationalOnly) return iso3 === selectedNationalOnly;
            return !adminFeatureCountries.has(iso3);
        })
        : [];

    // If no admin1 features and no fallback country features, bail out
    const hasAdmin1 = subGeo && subGeo.features.length > 0;
    if (!hasAdmin1 && nonSubFeatures.length === 0) {
        console.warn('[MAP-SUB] No features to draw');
        _g.selectAll('.admin1-path').remove();
        _g.selectAll('.quality-path').remove();
        _g.selectAll('.admin1-border-mesh').remove();
        _g.selectAll('.admin1-outline-mesh').remove();
        document.getElementById('map-year').textContent = year;
        return;
    }

    // Fit projection to the layer we actually draw. When a country is shown at
    // admin1 level, do not include the coarser national polygon: those sources
    // do not always share the same coastline and the national outline can peek
    // out below the subnational layer.
    const allFeatures = [
        ...(hasAdmin1 ? subGeo.features : []),
        ...nonSubFeatures,
    ];
    const combinedGeo = { type: 'FeatureCollection', features: allFeatures };
    const mobile = window.innerWidth <= 760;
    const padX = mobile ? 28 : 20;
    const padTop = mobile ? 16 : 20;
    const padBottom = mobile ? 46 : 20;
    _projection = d3.geoMercator()
        .fitExtent([[padX, padTop], [_width - padX, _height - padBottom]], combinedGeo);
    _path = d3.geoPath(_projection);
    _resetZoomTransform();

    // Compute values for admin1 features. Clone features per render so compare
    // mode does not share mutable `_value` between both map panels.
    const values = [];
    let adminRenderFeatures = [];
    if (hasAdmin1) {
        adminRenderFeatures = subGeo.features.map(f => {
            const props = f.properties || {};
            const iso3 = props.iso3;
            const adminName = props.admin_name;
            const val = DataLoader.getSubnationalValue(iso3, adminName, year, indicator);
            if (val != null && val !== 0) values.push(val);
            return {
                ...f,
                properties: {
                    ...props,
                    _value: val,
                },
            };
        });
    }

    // Compute values for non-subnational country features
    const nonSubRenderFeatures = nonSubFeatures.map(f => {
        const props = f.properties || {};
        const iso3 = props.iso3;
        const val = DataLoader.getValue(iso3, year, indicator, 'country');
        if (val != null && val !== 0) values.push(val);
        return {
            ...f,
            properties: {
                ...props,
                _value: val,
            },
        };
    });

    console.log('[MAP-SUB] year:', year, 'indicator:', indicator,
        'admin1 values:', hasAdmin1 ? subGeo.features.length : 0,
        'country fallback:', nonSubFeatures.length,
        'non-null values:', values.length);

    const colorDomain = _getGlobalMinMaxCached(indicator, 'subnational');
    _colorFn = _buildColorScale(values, scaleType, colorDomain);
    const _hasDivergingSub = colorDomain.gMin < 0 && colorDomain.gMax > 0;

    // --- No national base under admin1: avoid doubled/misaligned geometries.
    _g.selectAll('.subnational-base').remove();

    // --- Draw country-level fills for countries WITHOUT admin1 data ---
    _g.selectAll('.country-path').remove();

    if (nonSubFeatures.length > 0) {
        _g.selectAll('.country-path')
            .data(nonSubRenderFeatures, d => d.properties.iso3)
            .enter()
            .append('path')
            .attr('class', 'country-path')
            .attr('d', _path)
            .attr('fill', d => {
                const val = d.properties._value;
                if (val == null) return _noData();
                if (_hasDivergingSub) return _colorFn(val);
                return val > 0 ? _colorFn(val) : _noData();
            })
            // Thin neutral stroke (not fill-coloured) so dark-coloured
            // countries don't get a half-pixel halo on coastlines, while
            // still keeping a visible boundary against the page background.
            .attr('stroke', 'rgba(107,72,40,0.35)')
            .attr('stroke-width', 0.6)
            .attr('stroke-linejoin', 'round')
            .style('cursor', 'pointer')
            .on('click', (event, d) => {
                State.toggleCountry(d.properties.iso3);
            })
            .on('mouseenter', (event, d) => {
                const countryName = d.properties.name || DataLoader.getCountryName(d.properties.iso3);
                _mapTooltip(event, t('{name} (nacional)', { name: countryName }), d.properties._value, year);
            })
            .on('mousemove', (event) => showTooltip(event))
            .on('mouseleave', () => hideTooltip());
    }

    // --- Draw admin1 fills ---
    _g.selectAll('.admin1-path').remove();
    _g.selectAll('.admin1-border-mesh').remove();
    _g.selectAll('.admin1-outline-mesh').remove();

    if (hasAdmin1) {
        _g.selectAll('.admin1-path')
            .data(adminRenderFeatures, d => `${d.properties.iso3}::${d.properties.admin_name}`)
            .enter()
            .append('path')
            .attr('class', 'admin1-path')
            .attr('d', _path)
            .attr('fill', d => {
                const val = d.properties._value;
                if (val == null) return _noData();
                if (_hasDivergingSub) return _colorFn(val);
                return val > 0 ? _colorFn(val) : _noData();
            })
            // Borders are drawn separately by admin1-border-mesh and
            // admin1-outline-mesh below. Painting a 1.5px stroke in the fill
            // colour here leaked half a pixel beyond the polygon edge and
            // produced a dark halo around dark-coloured states on the coast.
            .attr('stroke', 'none')
            .style('cursor', 'pointer')
            .on('click', (event, d) => {
                const iso3 = d.properties.iso3;
                if (!selected.includes(iso3)) {
                    State.addCountry(iso3);
                }
            })
            .on('mouseenter', (event, d) => {
                const countryName = DataLoader.getCountryName(d.properties.iso3);
                // país sin desglose provincial: una sola unidad con la cifra nacional (capataz, 2-dic-2026)
                const nombre = d.properties.nacional
                    ? t('{name} (sin desglose provincial)', { name: countryName })
                    : `${d.properties.admin_name} (${countryName})`;
                _mapTooltip(event, nombre, d.properties._value, year, `${d.properties.iso3}|${d.properties.admin_name}`, 'subnational');
            })
            .on('mousemove', (event) => showTooltip(event))
            .on('mouseleave', () => hideTooltip());
        _drawQualityLayer(adminRenderFeatures, year, indicator,
            f => `${f.properties.iso3}|${f.properties.admin_name}`, 'subnational');
    }

    // --- Borders for country-level features (non-subnational countries) ---
    const topo = DataLoader.getTopo();
    if (topo && nonSubFeatures.length > 0) {
        // Draw borders only between the non-subnational countries
        const nonSubIsos = new Set(nonSubFeatures.map(f => f.properties.iso3));
        const borders = topojson.mesh(topo, topo.objects.countries,
            (a, b) => a !== b && nonSubIsos.has(a.properties.iso3) && nonSubIsos.has(b.properties.iso3));
        _g.selectAll('.border-mesh').remove();
        _g.append('path')
            .datum(borders)
            .attr('class', 'border-mesh')
            .attr('d', _path)
            .attr('fill', 'none')
            .attr('stroke', 'rgba(107,72,40,0.25)')
            .attr('stroke-width', 0.5)
            .attr('stroke-linejoin', 'round')
            .attr('pointer-events', 'none');
    }

    // --- Admin1 borders using topojson.mesh ---
    const subTopo = DataLoader.getSubnationalTopo();
    if (subTopo && hasAdmin1) {
        const borders = topojson.mesh(subTopo, DataLoader.getSubnationalObject(),
            (a, b) => a !== b
                && adminFeatureCountries.has(a.properties.iso3)
                && adminFeatureCountries.has(b.properties.iso3));
        _g.append('path')
            .datum(borders)
            .attr('class', 'admin1-border-mesh')
            .attr('d', _path)
            .attr('fill', 'none')
            .attr('stroke', 'rgba(107,72,40,0.3)')
            .attr('stroke-width', 0.5)
            .attr('stroke-linejoin', 'round')
            .attr('pointer-events', 'none');

        const outline = topojson.mesh(subTopo, DataLoader.getSubnationalObject(),
            (a, b) => a === b && adminFeatureCountries.has(a.properties.iso3));
        _g.append('path')
            .datum(outline)
            .attr('class', 'admin1-outline-mesh')
            .attr('d', _path)
            .attr('fill', 'none')
            .attr('stroke', 'rgba(107,72,40,0.5)')
            .attr('stroke-width', 1)
            .attr('stroke-linejoin', 'round')
            .attr('pointer-events', 'none');
    }

    document.getElementById(_yearLabelId).textContent = year;
    _updateLegend(values);
}

// Diverging palette: sinopia apagada (déficit) → cal (0) → verdigris, azul-verde de cal (superávit)
// balanza: azul = importa más, ocre = exporta más (como la portada: «ocre si exporta más de lo que importa»)
const DIV_COLORS = ['#24525c', '#6f98a0', '#efe6d4', '#d68f4c', '#86391a'];

function _buildColorScale(values, scaleType, domain = null) {
    if (values.length === 0) return () => SEQ_COLORS[0];

    const vMin = domain ? domain.gMin : d3.min(values);
    const vMax = domain ? domain.gMax : d3.max(values);
    if (!Number.isFinite(vMin) || !Number.isFinite(vMax) || vMin === vMax) {
        return () => SEQ_COLORS[Math.min(SEQ_COLORS.length - 1, 2)];
    }

    // Detect if values span both negative and positive (e.g. trade balance)
    if (vMin < 0 && vMax > 0) {
        // Use a diverging scale: reds for negative, greens for positive
        const absMax = Math.max(Math.abs(vMin), Math.abs(vMax));
        return d3.scaleDiverging()
            .domain([-absMax, 0, absMax])
            .interpolator(t => {
                // t goes from 0 (min) to 1 (max), with 0.5 = zero
                // Map to our DIV_COLORS palette
                const i = t * (DIV_COLORS.length - 1);
                const lo = Math.floor(i);
                const hi = Math.min(lo + 1, DIV_COLORS.length - 1);
                const frac = i - lo;
                return d3.interpolateRgb(DIV_COLORS[lo], DIV_COLORS[hi])(frac);
            });
    }

    // Create interpolator that follows ALL palette colors (avoids grey midtones)
    const seqInterp = d3.interpolateRgbBasis(SEQ_COLORS);

    if (scaleType === 'log') {
        const positiveValues = values.filter(v => v > 0);
        const safeMin = Math.max(1, domain ? vMin : d3.min(positiveValues));
        const logScale = d3.scaleLog()
            .domain([safeMin, Math.max(safeMin, vMax)])
            .range([0, 1])
            .clamp(true);
        return v => seqInterp(logScale(v));
    }
    // Use scalePow(0.4) for better distribution - expands low values, compresses highs
    const sqrtMin = Math.max(0, d3.min(values));
    const sqrtMax = d3.max(values);
    const powScale = d3.scalePow()
        .exponent(0.4) // more aggressive than sqrt (0.5)
        .domain([sqrtMin, sqrtMax])
        .range([0, 1])
        .clamp(true);
    return v => seqInterp(powScale(v));
}

function _getGlobalMinMax(indicator, geoLevel) {
    const data = DataLoader;
    const years = data.getYears();
    if (!years || !years.length) return { gMin: 0, gMax: 1 };

    let gMin = Infinity, gMax = -Infinity;

    if (geoLevel === 'subnational') {
        const subGeo = data.getSubnationalGeo(null);
        if (subGeo) {
            const subYears = data.getYears();
            subYears.forEach(y => {
                subGeo.features.forEach(f => {
                    const val = data.getSubnationalValue(f.properties.iso3, f.properties.admin_name, y, indicator);
                    if (val != null && val !== 0) {
                        if (val < gMin) gMin = val;
                        if (val > gMax) gMax = val;
                    }
                });
            });
        }

        // National fallback countries are part of subnational mode, especially
        // for land-use indicators that have no admin1 breakdown in the web JSON.
        const geo = data.getGeo();
        if (geo) {
            years.forEach(y => {
                geo.features.forEach(f => {
                    const iso3 = f.properties.iso3;
                    const val = data.getValue(iso3, y, indicator, 'country');
                    if (val != null && val !== 0) {
                        if (val < gMin) gMin = val;
                        if (val > gMax) gMax = val;
                    }
                });
            });
        }
    } else if (geoLevel === 'region') {
        const regionIds = Object.keys(REGIONS);
        years.forEach(y => {
            regionIds.forEach(regionId => {
                const val = data.getValue(regionId, y, indicator, 'region');
                if (val != null && val !== 0) {
                    if (val < gMin) gMin = val;
                    if (val > gMax) gMax = val;
                }
            });
        });
    } else {
        const geo = data.getGeo();
        if (geo) {
            years.forEach(y => {
                geo.features.forEach(f => {
                    const iso3 = f.properties.iso3;
                    const val = data.getValue(iso3, y, indicator, 'country');
                    if (val != null && val !== 0) {
                        if (val < gMin) gMin = val;
                        if (val > gMax) gMax = val;
                    }
                });
            });
        }
    }

    if (!Number.isFinite(gMin) || !Number.isFinite(gMax)) return { gMin: 0, gMax: 1 };
    return { gMin, gMax };
}

let _cachedLegendKey = '';
let _cachedGlobalMinMax = { gMin: 0, gMax: 1 };

function _getGlobalMinMaxCached(indicatorField, geoLevel) {
    const scaleType = State.get('scaleType');
    const axisMode = State.get('axisMode');
    const activeUnit = State.get('activeUnit');
    const cacheKey = `${indicatorField}|${State.get('activeCategory')}|${geoLevel}|${scaleType}|${axisMode}|${activeUnit}`;

    if (cacheKey !== _cachedLegendKey) {
        _cachedGlobalMinMax = _getGlobalMinMax(indicatorField, geoLevel);
        _cachedLegendKey = cacheKey;
    }

    return _cachedGlobalMinMax;
}

function _updateLegend(values) {
    const legend = document.getElementById('map-legend');
    if (!legend || values.length === 0) {
        if (legend) legend.innerHTML = '';
        return;
    }

    const indicatorField = _getDataField();
    const indicatorLabel = _getActiveIndicatorLabel();
    const unit = _getUnit();
    const geoLevel = State.get('geoLevel');
    const scaleType = State.get('scaleType');
    const axisMode = State.get('axisMode');
    const activeUnit = State.get('activeUnit');

    // Cache global min/max - recompute only when indicator/category/geoLevel/mode/unit changes
    const cacheKey = `${indicatorField}|${State.get('activeCategory')}|${geoLevel}|${scaleType}|${axisMode}|${activeUnit}`;
    if (cacheKey !== _cachedLegendKey) {
        _cachedGlobalMinMax = _getGlobalMinMax(indicatorField, geoLevel);
        _cachedLegendKey = cacheKey;
    }

    const { gMin, gMax } = _cachedGlobalMinMax;

    // Detect diverging scenario (negative + positive values)
    const isDiverging = gMin < 0 && gMax > 0;
    const legendColors = isDiverging ? DIV_COLORS : SEQ_COLORS.slice(1);

    const unitLabel = unit && unit !== 'index100' ? ` (${uShow(unit)})` : '';
    const scaleLabel = State.get('scaleType') === 'log' ? t(' · escala logarítmica') : '';

    // The bar used to show eight equal cells with only the two end labels, so a
    // colour could not be read back as a value (INFORME.md 4.2, web_latam). The
    // cells are now sampled from the very same colour function the map uses and
    // each class boundary is ticked, with a label every other tick.
    const N = legendColors.length;
    const at = _legendValueAt(values, gMin, gMax, isDiverging);
    const cells = [];
    const ticks = [];
    for (let i = 0; i < N; i++) {
        const mid = at((i + 0.5) / N);
        const col = (typeof _colorFn === 'function' && Number.isFinite(mid))
            ? _colorFn(mid) : legendColors[i];
        cells.push(`<div class="map-legend-cell" style="background:${col}"></div>`);
    }
    // On a narrow screen five labels collide, so the cadence widens instead of
    // falling back to just the two ends (which is the bug being fixed here).
    const every = window.innerWidth < 720 ? Math.max(2, Math.ceil(N / 2)) : 2;
    for (let i = 0; i <= N; i++) {
        const v = at(i / N);
        // En la escala divergente se rotulan los extremos y las dos fronteras de la
        // clase neutra (±), que es lo que hay que poder leer; en la secuencial, una de cada dos.
        const show = isDiverging
            ? (i === 0 || i === N || i === Math.floor(N / 2) || i === Math.ceil(N / 2))
            : ((i % every === 0) || i === N);
        const pos = (i / N) * 100;
        const edge = i === 0 ? ' at-start' : (i === N ? ' at-end' : '');
        ticks.push(`<span class="map-legend-tick${edge}" style="left:${pos}%">` +
                   `${show && Number.isFinite(v) ? fmtUnit(v, unit) : ''}</span>`);
    }

    legend.innerHTML = `
        <div class="map-legend-title">${indicatorLabel}${unitLabel}${scaleLabel}</div>
        <div class="map-legend-bar">${cells.join('')}</div>
        <div class="map-legend-labels map-legend-labels-ticked">${ticks.join('')}</div>
        <div class="map-legend-foot">
            <span class="map-legend-nodata"><i></i>${t('Sin dato')}</span>
        </div>
    `;
    _thinLegendLabels(legend);
}

/* Dos etiquetas de la barra pueden pisarse («252.7 M t1097.0 M t» en Comercio):
   tras pintar, la que invade a su vecina se calla, y si la que choca es la del
   extremo derecho, calla la anterior, porque el rango se lee por sus extremos. */
function _thinLegendLabels(legend) {
    const ticks = Array.from(legend.querySelectorAll('.map-legend-tick')).filter(t => t.textContent);
    let prev = null;
    for (const t of ticks) {
        if (!prev) { prev = t; continue; }
        const a = prev.getBoundingClientRect(), b = t.getBoundingClientRect();
        if (b.left < a.right + 6) {
            if (t.classList.contains('at-end')) { prev.textContent = ''; prev = t; }
            else { t.textContent = ''; }
        } else prev = t;
    }
}

/* Inverse of the transform _buildColorScale applies, so that a position on the
   legend bar can be written back as a value. Mirrors that function branch by
   branch on purpose: if the colour scale changes, this has to change with it.
   Note the pow branch reads the year's own values, exactly as the map does. */
function _legendValueAt(values, gMin, gMax, isDiverging) {
    if (isDiverging) {
        const absMax = Math.max(Math.abs(gMin), Math.abs(gMax));
        return t => -absMax + t * 2 * absMax;
    }
    if (State.get('scaleType') === 'log') {
        const safeMin = Math.max(1, gMin);
        const sc = d3.scaleLog()
            .domain([safeMin, Math.max(safeMin * 1.0001, gMax)])
            .range([0, 1]).clamp(true);
        return t => sc.invert(t);
    }
    const vMin = Math.max(0, d3.min(values));
    const vMax = d3.max(values);
    if (!Number.isFinite(vMin) || !Number.isFinite(vMax) || vMin === vMax) {
        return () => vMax;
    }
    const sc = d3.scalePow().exponent(0.4)
        .domain([vMin, vMax]).range([0, 1]).clamp(true);
    return t => sc.invert(t);
}

function _getDataField() {
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return 'production';
    const activeUnit = State.get('activeUnit');
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.id === State.get('activeIndicator')) {
                // Use GJ variant if unit toggle is set to GJ and indicator has it
                if (activeUnit === 'GJ' && ind.dataFieldGJ) return ind.dataFieldGJ;
                return ind.dataField;
            }
        }
    }
    return 'production';
}

function _getUnit() {
    const mode = State.get('axisMode');
    if (mode === 'index') return 'index100';
    if (mode === 'pct_total' || mode === 'pct_territory') return '%';

    const activeUnit = State.get('activeUnit');
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return 'toneladas';
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.id === State.get('activeIndicator')) {
                if (activeUnit === 'GJ' && ind.dataFieldGJ) {
                    return ind.dataField === 'yield' ? 'GJ/ha' : 'GJ';
                }
                return ind.unit;
            }
        }
    }
    return 'toneladas';
}

function _getActiveIndicatorLabel() {
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return '';
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.id === State.get('activeIndicator')) return ind.label;
        }
    }
    return '';
}

function _getActiveCategoryLabel() {
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    return cat ? cat.label : '';
}

/** Build a complete tooltip for the map - always shows territory, value+unit, indicator, crop, category, year */
function _mapTooltip(event, entityName, val, year, code = null, geoLevel = 'country') {
    const unit = _getUnit();
    const indicatorLabel = _getActiveIndicatorLabel();
    const categoryLabel = _getActiveCategoryLabel();
    const cropItem = State.get('cropItem');
    const cropLabel = cropItem && cropItem !== 'all' ? shortItemLabel(cropItem) : '';

    // Sub line: Category - Indicator - Crop - Year
    const parts = [categoryLabel, indicatorLabel];
    if (cropLabel) parts.push(htmlPicto(cropItem, { tam: 18, clase: 'vivo' }) + cropLabel);
    const sub = parts.join(' · ') + ` · ${year}`;

    // Procedencia de la casilla: fuente o metodo (data/procedencia/); si no aplica (bilateral), la marca de estimado
    let q = '';
    const prov = code && val != null && geoLevel !== 'subnational' ? provHTML({ ent: code, year, dataField: _getDataField() }) : '';
    if (prov) q = prov;
    else if (code && val != null && typeof DataLoader.getEstShare === 'function') {
        const e = DataLoader.getEstShare(code, year, _getDataField(), geoLevel);
        if (e != null) q = `<br><span class="tt-calidad${e < 5 ? ' tt-calidad--obs' : ''}">${qualityLabel(e)}</span>`;
    }
    // Regla «0 o NA» (comercio directo): un pais sin dato dice que no hay dato y por que; un agregado dice
    // cuantos paises suma ese año
    let value = fmtUnit(val, unit);
    let extra = '';
    const field = _getDataField();
    if (val == null && code && geoLevel === 'country' && typeof DataLoader.getNoDataInfo === 'function') {
        const info = DataLoader.getNoDataInfo(code, year, field);
        const inc = info?.incluido ? DataLoader.incluidoTexto(info.incluido) : null;
        if (inc) {
            value = inc.valor;
            if (inc.motivo) extra += `<br>${inc.motivo}`;
        } else if (info) {
            value = field === 'balance' ? t('Comercio neto: sin dato') : `${indicatorLabel}: ${t('sin dato')}`;
            if (field === 'balance' && info.known != null) extra += `<br>${t('Exportaciones conocidas: {x} t', { x: fmt(info.known) })}`;
            if (info.flow) {
                const f = info.flow === 'import'
                    ? (info.from != null ? t('importaciones con fuente desde {anio}', { anio: info.from }) : t('sin importaciones con fuente'))
                    : (info.from != null ? t('exportaciones con fuente desde {anio}', { anio: info.from }) : t('sin exportaciones con fuente'));
                extra += `<br>${f}`;
            }
        }
    }
    if (val != null && code && typeof DataLoader.getAggregateCount === 'function') {
        const cnt = DataLoader.getAggregateCount(code, year, field, geoLevel);
        if (cnt) extra += `<br><span class="tt-calidad">${t('suma de {n} de {N} países con dato', cnt)}</span>`;
    }
    showTooltip(event, {
        title: entityName,
        value,
        sub: sub + q + extra,
    });
}





