/* app.js - Main application controller for Atlas Agrario de América Latina */

import State from './state.js?v=20260908b';
import DataLoader from './data-loader.js?v=20260908b';
import { COUNTRIES, REGIONS, CATEGORY_ICONS, VIEWS, CAT_COLORS, fmt, fmtUnit, shortItemLabel, shortEntityLabel, partnerLabel } from './utils.js?v=20260908b';
import { initMapView, updateMapView, mapSymbolsOk, mapModeActivo } from './views/map-view.js?v=20261203';
import { initTrendView, updateTrendView } from './views/trend-view.js?v=20260908b';
import { initTreemapView, updateTreemapView } from './views/treemap-view.js?v=20260908b';
import { initRankingView, updateRankingView } from './views/ranking-view.js?v=20260908b';
import { initTableView, updateTableView } from './views/table-view.js?v=20260908b';
import { initBilateralView, updateBilateralView } from './views/bilateral-view.js?v=20261203d';
import { initCountryProfileView, updateCountryProfileView } from './views/country-profile.js?v=20260908b';
import { initWikiView, updateWikiView, setWikiCountry } from './views/wiki-view.js?v=20261203';
import { initTimeline, updateTimeline } from './components/timeline.js?v=20260908b';
import { initTooltip, showTooltip, hideTooltip } from './components/tooltip.js?v=20260908b';
import ExportShare from './export-share.js?v=20260908b';
import { t, tt, EN, LOCALE, num, selectorIdiomaHTML, engancharIdioma } from './i18n.js';
import { htmlPicto } from './pictos/latam.js';
import { provFila } from './components/procedencia.js?v=20261201p';

/* The URL the reader arrived with, captured before anything can rewrite it. */
const _initialHash = location.hash;

// Juan (1-dic-2026): «en temas, poner por defecto Cultivos»: es el tema con que se abre el atlas sin enlace
// (State.activeCategory = 'agriculture') y va el primero de la columna de temas.
const CATEGORY_ORDER = ['agriculture', 'landuse', 'livestock', 'trade', 'labor', 'footprints', 'socioeconomic'];

// v2: declarado arriba porque init() corre al importar el modulo (zona muerta temporal)
const _VIEW_LABELS = { map: t('Mapa'), bilateral: t('Flujos'), trend: t('Líneas'), treemap: t('Composición'), ranking: t('Ranking'), table: t('Tabla') };
const _VIEW_ORDER = ['map', 'bilateral', 'trend', 'treemap', 'ranking', 'table'];

const CATEGORY_LEADS = {
    agriculture: t('Qué se cosechaba, cuánta tierra ocupaba cada cultivo y cuánto rendía.'),
    livestock: t('Cuántos animales había en cada país, especie a especie.'),
    landuse: t('Cómo se repartía la tierra entre cultivos, pastos, bosque y otros usos.'),
    trade: t('Qué productos agrarios salían y entraban, y con qué socios.'),
    labor: t('Cuánta gente trabajaba en el campo y cuántas horas.'),
    footprints: t('La tierra y el trabajo que llevan dentro lo que se produce, se exporta y se importa.'),
    socioeconomic: t('Cómo se repartía la tierra y qué reformas agrarias hubo.'),
};

/* Grupos de indicadores que tienen que distinguirse de un vistazo (Juan, 1-dic-2026: «el comercio directo y el
   bilateral se diferencian mal»): marca de color e icono propios, una linea que dice que es cada uno. La unidad
   sale de los indicadores del grupo; si el comercio directo trae dos bases (producto / equivalente primario),
   se pintan las dos como pastillas que se pulsan (ver _tradeBasePills). */
const GROUP_STYLE = {
    trade_direct: {
        tone: 'directo',
        what: t('Por país'),
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V5M16 20v-8M22 20H2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    },
    bilateral: {
        tone: 'bilateral',
        what: t('Por socio comercial'),
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="17" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="19" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7.2 15.3C10 9 14 8 16.6 7.6M14.5 5.6l2.3 2-2 2.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
};

/* El subnacional del contrato v1.10.2 esta «en sustitucion, no usar» (titulos de sus tres tablas). Solo se
   enciende si metadata.fuente.subnacional_activo es true, que build_all.py pondra cuando la base lo publique. */
function _subnationalEnabled() {
    return DataLoader.getMetadata()?.fuente?.subnacional_activo === true;
}

let _subPanelCat = null;
const _spanCache = new Map();
let _pendingInd = null;   // {cat, id}: indicador elegido en la vista previa de un tema (barra izquierda)


const ITEM_PICKER_LABELS = {
    landuse:     { title: t('Seleccionar uso'), search: t('Buscar uso...'), all: t('Todos los usos'), header: t('USOS DEL SUELO') },
    agriculture: { title: t('Seleccionar cultivo'), search: t('Buscar cultivo...'), all: t('Todos los cultivos'), header: t('CULTIVOS') },
    trade:       { title: t('Seleccionar producto'), search: t('Buscar producto...'), all: t('Todos los productos'), header: t('PRODUCTOS') },
    livestock:   { title: t('Seleccionar especie'), search: t('Buscar especie...'), all: t('Todas las especies'), header: t('ESPECIES') },
    labor:       { title: t('Seleccionar tipo'), search: t('Buscar tipo...'), all: t('Todos los tipos'), header: t('TIPOS DE PRODUCTO') },
};

const ITEM_FACET_LABEL = {
    agriculture: 'producto',
    trade: 'producto',
    livestock: 'especie',
    landuse: 'uso',
    labor: 'tipo',
};

const FOOTPRINT_DIMENSIONS = [
    { id: 'land', label: t('Tierra') },
    { id: 'labor', label: t('Trabajo') },
];

const FOOTPRINT_FLOWS = [
    { id: 'footprint', label: t('Huella') },
    { id: 'production', label: t('Producción'), shortLabel: t('Prod.') },
    { id: 'imports', label: t('Importaciones'), shortLabel: t('Import.') },
    { id: 'exports', label: t('Exportaciones'), shortLabel: t('Export.') },
];

const CATEGORY_SOURCE_INFO = {
    agriculture: {
        sources: t('Base agraria de América Latina (latam_agriculture): anuarios del IIA, Mitchell, FAO, estadísticas nacionales y FAOSTAT desde 1961. Cada casilla lleva su fuente o su método de relleno.'),
        method: t('Las cifras de fuente se conservan; los huecos los completa la base (interpolación, extrapolación o retropolación con un indicador) y lo marca por casilla. El rendimiento es producción entre superficie.'),
    },
    trade: {
        sources: t('Base agraria de América Latina: comercio directo (exportaciones e importaciones) y comercio bilateral por socio y producto.'),
        // frase de la capataz de LATAM (1-dic-2026), provisional hasta la medida de la 1.11; con `bases` en los
        // datos (prototipo del comercio de la 1.11) el texto cambia: ver _tradeMethodText
        get method() { return _tradeMethodText(); },
    },
    landuse: {
        sources: t('Base agraria de América Latina: tierra de cultivo, pastos, bosque, otra vegetación natural y suelo urbano, por país.'),
        method: t('Antes de 1961 muchas cifras salen de LUH2 calibrado con FAO 1961; la marca de estimado lo dice casilla a casilla.'),
    },
    livestock: {
        sources: t('Base agraria de América Latina: cabezas por especie, de censos y anuarios históricos y FAOSTAT desde 1961.'),
        method: t('Bovinos es la suma de bovinos de leche y de carne. Los huecos los completa la base y los marca por casilla.'),
    },
};

/* Texto de método del comercio directo, correcto con y sin bases (producto / equivalente primario). */
function _tradeMethodText() {
    if (DataLoader.getTradeBases().length > 1) {
        return t('Por defecto, el comercio directo va en toneladas del producto tal como se comercia (el azúcar, en azúcar). Con «t en equivalente primario», cada elaborado se convierte a su materia prima (el azúcar a caña, la harina a trigo). El bilateral va en toneladas del producto tal como se comercia, repartido por país de destino u origen; el equivalente primario no es comparable con él. Antes del primer año con fuente de cada país y flujo no hay dato (no es cero). La suma de una región o de América Latina cuenta solo los países con dato ese año. El comercio neto (exportaciones menos importaciones) solo sale desde que hay exportaciones e importaciones con fuente.');
    }
    return t('El comercio directo va en toneladas de equivalente primario: cada producto elaborado se convierte a su materia prima (el azúcar a caña, la harina a trigo). El bilateral va en toneladas del producto tal como se comercia, repartido por país de destino u origen. Por eso los dos totales no coinciden; para compararlos hay que convertir el bilateral a primario. La balanza es exportaciones menos importaciones cuando hay las dos.');
}

const FOOTER_SOURCE_LABELS = {
    agriculture: t('Fuentes: IIA · Mitchell · FAO · estadísticas nacionales · FAOSTAT'),
    trade: t('Fuentes: comercio directo y bilateral de la base'),
    landuse: t('Fuentes: censos y estadísticas nacionales · LUH2 · FAOSTAT'),
    livestock: t('Fuentes: censos ganaderos · anuarios · FAOSTAT'),
};

const DATASET_CITATIONS = {
    default: 'Infante-Amate et al. (forthcoming). Latin American Agrarian Database.',
    labor: 'Infante-Amate and Escalante (forthcoming). Agricultural Labour Database for Latin America.',
    footprints: 'Infante-Amate and Escalante (forthcoming). Agricultural Labour Database for Latin America.',
};

const INDICATOR_HELP = {
    production: t('Producción física anual del cultivo o conjunto de cultivos seleccionados. Es aditiva por producto y territorio.'),
    area: t('Superficie cosechada o cultivada asociada al producto seleccionado. Es una magnitud aditiva.'),
    yield: t('Rendimiento por hectárea. Es un cociente, por eso no debe sumarse como si fuera producción.'),
    exports: t('Exportaciones agrarias directas del territorio seleccionado hacia el resto del mundo, agregadas por producto.'),
    imports: t('Importaciones agrarias directas recibidas por el territorio seleccionado, agregadas por producto.'),
    balance: t('Exportaciones menos importaciones. Puede ser positivo o negativo y no conviene tratarlo como participación porcentual.'),
    bilateral_exports: t('Flujos bilaterales de exportación desde el origen latinoamericano hacia cada socio. El mapa mundial muestra los principales socios del año y producto seleccionados.'),
    bilateral_imports: t('Flujos bilaterales de importación desde cada socio hacia el territorio latinoamericano seleccionado.'),
    bilateral_balance: t('Saldo bilateral entre exportaciones e importaciones para el socio seleccionado. Puede ser positivo o negativo.'),
    land_footprint: t('Huella de tierra asociada al consumo agrario: tierra doméstica consumida en el país más tierra incorporada en importaciones.'),
    land_production: t('Tierra incorporada en la producción agraria territorial.'),
    land_imports: t('Tierra incorporada en importaciones agrarias consumidas por el territorio.'),
    land_exports: t('Tierra incorporada en exportaciones agrarias enviadas al exterior.'),
    labor_footprint: t('Huella de trabajo asociada al consumo agrario: horas domésticas consumidas en el país más horas incorporadas en importaciones.'),
    labor_production: t('Horas de trabajo agrario incorporadas en la producción territorial.'),
    labor_imports: t('Horas de trabajo agrario incorporadas en importaciones consumidas por el territorio.'),
    labor_exports: t('Horas de trabajo agrario incorporadas en exportaciones enviadas al exterior.'),
    land_area: t('Superficie dedicada a cada uso del suelo, en km², tal como la publica la base.'),
    heads: t('Número de cabezas de ganado. Sirve para el stock físico, pero no compara bien especies de tamaños muy distintos (una gallina cuenta como una vaca).'),
    lu: t('Unidades ganaderas, una conversión del stock animal a una unidad común para comparar especies.'),
    grass_intake: t('Energía anual de forraje o alimentación asociada al stock ganadero.'),
    workers: t('Personas ocupadas en actividades agrarias. Si seleccionas un tipo de producto, muestra el trabajo asignado a ese tipo en la base de huella laboral.'),
    workers_forestry: t('Personas ocupadas en agricultura y actividades forestales cuando la fuente las presenta conjuntamente.'),
    workers_livestock: t('Personas ocupadas en ganadería estimadas a partir del componente ganadero.'),
    hours: t('Horas anuales de trabajo agrario, expresadas en millones de horas. Con tipo de producto seleccionado, muestra las horas asignadas a ese tipo.'),
    hours_forestry: t('Horas anuales de agricultura y forestal cuando la fuente combina ambas actividades.'),
    hours_livestock: t('Horas anuales de trabajo ganadero estimadas.'),
    share: t('Participación del empleo agrario en el empleo total. Es un porcentaje, no una cantidad aditiva.'),
    land_gini: t('Índice de concentración de la propiedad o distribución de la tierra. Cero sería igualdad perfecta y uno máxima concentración.'),
    gini_disp: t('Índice de Gini de ingreso disponible, después de impuestos y transferencias cuando la fuente lo permite.'),
    gini_mkt: t('Índice de Gini de ingreso de mercado, antes del efecto redistributivo de impuestos y transferencias.'),
    reform_total_pc: t('Tierra afectada por reforma agraria en el año, expresada como porcentaje de la tierra cultivable. Mide alcance anual, no producción.'),
    reform_intensity: t('Código ordinal de intensidad de reforma agraria. Los valores ordenan intensidad institucional, no son una cantidad física.'),
    reform_binary: t('Indicador 0/1 de presencia de legislación o episodio de reforma agraria. Sirve para identificar eventos, no magnitudes.'),
};

function _orderedCategories(meta) {
    const order = new Map(CATEGORY_ORDER.map((id, i) => [id, i]));
    return [...(meta?.categories || [])].sort((a, b) => {
        const ai = order.has(a.id) ? order.get(a.id) : 99;
        const bi = order.has(b.id) ? order.get(b.id) : 99;
        return ai - bi;
    });
}

// Guard flag: while true, intermediate State changes inside _onCategoryChange
// should NOT trigger redundant view updates (data may not match the new category yet).
let _categoryChanging = false;
let _categoryChangeSeq = 0;
let _aboutCoverageLoaded = false;

/* -----------------------------------------------
   Initialization
   ----------------------------------------------- */
(function init() {
  try {
    console.log('[INIT] Starting app initialization...');
    const meta = DataLoader.getMetadata();
    if (!meta) {
        console.error('[INIT] FAIL: Metadata not loaded');
        return;
    }
    console.log('[INIT] Metadata OK, categories:', meta.categories?.length);

    // Init views FIRST (before anything that might call updateXxxView)
    initTooltip();
    initMapView();
    initTrendView();
    initTreemapView();
    initRankingView();
    initTableView();
    try { initBilateralView(); } catch(e) { console.warn('[INIT] Bilateral init error (cached?):', e.message); }
    initCountryProfileView();
    initWikiView();
    initTimeline();
    console.log('[INIT] Views initialized');

    // Build UI
    _buildSidebar(meta);
    _buildTopViews();
    _buildIndicatorPanel(meta);
    _buildSelectionBar();
    _buildRightPanel(meta);
    _buildLangSwitch();
    console.log('[INIT] UI built');

    // Preload subnational data in background (so it's ready when user clicks Subnacional).
    // Not on a phone: subnational.json + its topology are 4.3 MB, they were the single
    // largest item in a mobile first view, and _onGeoLevelChange() already awaits the load
    // the first time somebody actually taps "Subnacional".
    if (!_isNarrowViewport() && _subnationalEnabled()) DataLoader.loadSubnational();
    if (!_subnationalEnabled() && State.get('geoLevel') === 'subnational') State.set('geoLevel', 'country');

    // Sync yearRange with loaded data - use effective range based on actual data availability
    _updateYearRangeFromData();
    const effectiveRange = State.get('yearRange');
    if (effectiveRange) {
        State.set('currentYear', effectiveRange[1]);
        updateTimeline();
    }

    // State subscriptions
    State.subscribe('activeView', _switchView);
    State.subscribe('activeCategory', () => _onCategoryChange(meta));
    State.subscribe('activeIndicator', _onIndicatorChange);
    State.subscribe('currentYear', _onYearChange);
    State.subscribe('yearRange', () => {
        updateTimeline();
        _updateCurrentView();
        if (_isSplitActive()) updateTrendView();
    });
    State.subscribe('selectedCountries', () => {
        _buildSelectionBar();
        // «Top productos» depende del territorio (en el bilateral, del exportador elegido en su desplegable).
        _rehacerProductosDelAnio();
        if (_isBilateralIndicator()) _buildRPPartners();
        if (State.get('activeView') === 'trend') {
            _updateYearRangeFromData();
            updateTimeline();
        }
    });
    State.subscribe('geoLevel', _onGeoLevelChange);
    window.addEventListener('latam:subitem', () => { if (State.get('geoLevel') === 'subnational') _updateAllViews(); });
    State.subscribe('geoLevel', () => { _updateMapCaption(); _updateHeadMeta(); });
    State.subscribe('currentYear', () => _updateMapCaption());
    State.subscribe('compareMode', () => {
        _buildRPOptions();
        updateTimeline();
        _updateCurrentView();
    });
    State.subscribe('startYear', () => {
        updateTimeline();
        _updateCurrentView();
    });
    State.subscribe('splitMode', () => {
        _applySplitLayout();
        _buildRPOptions();
        _updateCurrentView();
        if (_isSplitActive()) updateTrendView();
        setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    });
    // Re-evaluate split eligibility when the window crosses the breakpoint
    window.addEventListener('resize', () => {
        const wasSplit = document.body.classList.contains('split-active');
        _applySplitLayout();
        if (_isSplitActive() && !wasSplit) updateTrendView();
    });
    _initRightPanelResize();
    _initResponsivePanels();
    _initMobileRightPanelDismiss();

    // Geo pills (if any remain in the DOM)
    document.querySelectorAll('.geo-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            State.set('geoLevel', btn.dataset.level);
            document.querySelectorAll('.geo-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    // Toggle right panel
    document.getElementById('btn-toggle-panel')?.addEventListener('click', () => {
        const panel = document.getElementById('right-panel');
        if (!panel) return;
        _setRightPanelOpen(panel.classList.contains('hidden'));
    });
    document.getElementById('right-panel-close')?.addEventListener('click', () => {
        _setRightPanelOpen(false);
    });
    _bindIndicatorInfoButton();
    document.getElementById('v5-sub-fold')?.addEventListener('click', () => _setSubPanelOpen(false));
    document.getElementById('v5-sub-unfold')?.addEventListener('click', () => {
        _setSubPanelOpen(document.getElementById('v5-sub')?.classList.contains('is-folded'));
    });
    if (_isNarrowViewport()) _setSubPanelOpen(false);
    document.addEventListener('click', ev => {
        // movil: tocar fuera de la columna de indicadores la pliega
        if (!_isNarrowViewport() || document.body.classList.contains('v5-sub-folded')) return;
        if (ev.target.closest?.('#v5-sub, #v5-sub-unfold, #sidebar')) return;
        _setSubPanelOpen(false);
    });
    document.addEventListener('keydown', ev => {
        if (ev.target.closest?.('input, textarea, select, [contenteditable]') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.key === 'o' || ev.key === 'O') {
            const panel = document.getElementById('right-panel');
            if (panel) _setRightPanelOpen(panel.classList.contains('hidden'));
        }
    });
    window.addEventListener('resize', () => _moveViewPill(false));

    // Info / about buttons
    document.querySelectorAll('.about-toggle-btn').forEach(btn => btn.addEventListener('click', () => {
        if (State.get('activeView') === 'about') {
            State.set('activeView', 'map');
        } else {
            _activateAboutSection('equipo', meta);
            State.set('activeView', 'about');
        }
    }));

    // Download/export dialog
    document.getElementById('btn-csv').addEventListener('click', _downloadDataPackage);

    // Permalink, PNG of the current panel and reset (export-share.js).
    ExportShare.init({
        sourceText: () => document.getElementById('footer-source')?.textContent || '',
        titleText: () => {
            const c = document.getElementById('category-label')?.textContent || '';
            const i = document.getElementById('indicator-label')?.textContent || '';
            return [t('América Latina'), c, i].filter(Boolean).join(' · ');
        },
    });

    // Fullscreen
    document.getElementById('btn-fs').addEventListener('click', _toggleFullscreen);

    // Info: la metodologia que vale es la vista Metodologia (wiki); la seccion antigua de Info se ha quitado
    document.getElementById('info-goto-metodo')?.addEventListener('click', () => {
        State.set('activeView', 'wiki');
        _updateSidebarActiveState();
    });

    // About navigation
    document.querySelectorAll('.about-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.goto) {   // «Metodología»: no es una sección de Info, es la vista Metodología
                State.set('activeView', btn.dataset.goto);
                _updateSidebarActiveState();
                return;
            }
            _activateAboutSection(btn.dataset.section, meta);
        });
    });

    // Update year display
    document.getElementById('tl-year').textContent = State.get('currentYear');

    // A link that carries state has to reproduce the view. Applied before the
    // first render so nothing is drawn twice, and only then is the URL writer
    // allowed to start (otherwise it would overwrite the incoming hash).
    // un enlace con tema e indicador (p. ej. desde la portada): el indicador sobrevive a la carga asíncrona del tema
    try {
        const h = new URLSearchParams(String(_initialHash || '').replace(/^#/, ''));
        if (h.get('cat') && h.get('ind')) _pendingInd = { cat: h.get('cat'), id: h.get('ind') };
    } catch (e) { /* enlace sin estado */ }
    try { ExportShare.applyHash(_initialHash); } catch (e) { console.warn('permalink:', e); }
    ExportShare.markReady();

    // Mark init done so selection bar updates trigger view refreshes
    _initDone = true;

    // Ensure initial view panel is activated
    _switchView(State.get('activeView'));

    // Trigger initial render - use rAF to ensure DOM has reflowed after panel activation
    requestAnimationFrame(() => {
        _updateAllViews();
        // Rebuild right panel after data is loaded and views rendered
        _buildRPOptions();
        _buildRPProducts();
        _buildRPPartners();
        _buildRPTerritories();
        requestAnimationFrame(() => _updateAllViews());
    });

    console.log('[INIT] Atlas Agrario initialized OK');
  } catch (err) {
    console.error('[INIT] CRASH:', err, err?.stack);
  }
})();

/* -----------------------------------------------
   About: methodology and coverage
   ----------------------------------------------- */
async function _ensureAboutCoverage(meta) {
    if (_aboutCoverageLoaded) return;
    const summary = document.getElementById('coverage-summary');
    const grid = document.getElementById('coverage-grid');
    if (!summary || !grid) return;

    _aboutCoverageLoaded = true;
    summary.innerHTML = `<span class="coverage-loading">${t('Calculando cobertura desde los JSON actuales del visor...')}</span>`;
    grid.innerHTML = '';

    try {
        const cats = _orderedCategories(meta).filter(cat => cat.enabled);
        const results = await Promise.all(cats.map(async cat => {
            const data = await DataLoader.loadCategory(cat.id);
            return { cat, data };
        }));

        // El bilateral (data/bilateral.json, 10 MB) solo se carga cuando hace falta; sin el, sus dos indicadores
        // salian «Sin datos» en la cobertura aunque la base los trae. loadBilateral pone sus totales en trade.
        if (results.some(item => item.cat.id === 'trade') && !DataLoader.isBilateralLoaded?.()) {
            try { await DataLoader.loadBilateral?.(); } catch (err) { console.warn('[ABOUT] Bilateral coverage unavailable:', err); }
        }

        // Escala comun de años para las barras: del primer al ultimo año con dato de todos los temas
        const span = _mergeCoverageRanges(results.map(item => _dataYearRange(item.data)).filter(Boolean));
        const cards = results.map(({ cat, data }) => _buildCoverageCard(cat, data, span));
        if (_subnationalEnabled()) try {
            await DataLoader.loadSubnational();
            cards.push(_buildSubnationalCoverageCard(DataLoader.getSubnationalData()));
        } catch (err) {
            console.warn('[ABOUT] Subnational coverage unavailable:', err);
        }

        grid.innerHTML = cards.join('');

        const totalIndicators = results.reduce((sum, item) => sum + _indicatorEntries(item.cat).length, 0);
        const totalCountries = new Set(results.flatMap(item => Object.keys(item.data?.countries || {}))).size;
        const globalRange = _formatRange(_mergeCoverageRanges(
            results.map(item => _dataYearRange(item.data)).filter(Boolean)
        ));
        const totalObs = results.reduce((sum, item) => sum + _indicatorEntries(item.cat)
            .reduce((acc, entry) => acc + _coverageRow(entry, item.data).observations, 0), 0);
        const atlas = _coverageAtlas(results);
        summary.innerHTML = `
            <div class="info-kpis info-kpis--6">
                <div class="info-kpi"><span class="info-kpi__k">${t('Países')}</span><span class="info-kpi__n">${totalCountries}</span><span class="info-kpi__s">${t('con algún dato')}</span></div>
                <div class="info-kpi"><span class="info-kpi__k">${t('Años')}</span><span class="info-kpi__n">${globalRange}</span><span class="info-kpi__s">${t('comercio desde 1840; el resto desde 1900')}</span></div>
                <div class="info-kpi"><span class="info-kpi__k">${t('Cultivos')}</span><span class="info-kpi__n">${atlas.nCrops}</span><span class="info-kpi__s">${t('distintos (los 20 mayores de cada país)')}</span></div>
                <div class="info-kpi"><span class="info-kpi__k">${t('Especies')}</span><span class="info-kpi__n">${atlas.nSpecies}</span><span class="info-kpi__s">${t('de ganado, y {n} productos animales', { n: atlas.nAnimal })}</span></div>
                <div class="info-kpi"><span class="info-kpi__k">${t('Productos comerciados')}</span><span class="info-kpi__n">${atlas.nTrade}</span><span class="info-kpi__s">${t('en el comercio directo')}</span></div>
                <div class="info-kpi"><span class="info-kpi__k">${t('De fuente')}</span><span class="info-kpi__n">${atlas.obsCrops != null ? Math.round(atlas.obsCrops) + ' %' : '&mdash;'}</span><span class="info-kpi__s">${t('de las toneladas de cultivos; el resto, estimado')}</span></div>
            </div>
            ${atlas.html}
            <p class="info-nota">${tt('Todo se calcula en el momento desde los JSON que carga el visor (data/) y la marca <code>_est</code> de la base (parte estimada de cada cifra, 0-100). La parte de fuente se pondera por la cifra: &Sigma; cifra &times; (1 &minus; est) / &Sigma; cifra.', 'Everything is calculated on the fly from the JSON files the viewer loads (data/) and the <code>_est</code> flag of the database (estimated share of each figure, 0-100). The source share is weighted by the figure: &Sigma; figure &times; (1 &minus; est) / &Sigma; figure.')} ${indicatorsNote(totalIndicators, totalObs)} ${tt('No sustituye a la', 'It does not replace the')} <button type="button" class="info-link" data-goto="wiki">${t('metodología')}</button>.</p>
        `;
        _wireCoverageAtlas(summary, atlas);
        summary.querySelector('[data-goto="wiki"]')?.addEventListener('click', () => {
            State.set('activeView', 'wiki');
            _updateSidebarActiveState();
        });
    } catch (err) {
        _aboutCoverageLoaded = false;
        console.error('[ABOUT] Coverage failed:', err);
        summary.innerHTML = `<span class="coverage-error">${t('No se pudo calcular la cobertura. Revisa la consola del navegador.')}</span>`;
    }
}

function indicatorsNote(nInd, nObs) {
    return t('Debajo, el detalle de los {n} indicadores ({o} casillas país-año y región-año con dato).', { n: nInd, o: _fmtInt(nObs) });
}

/* «Cobertura como boundaries» (Juan, 1-dic-2026): el alcance de la base de un vistazo. Tiras por tema (America
   Latina, año a año) y matriz pais x año del tema elegido, coloreadas por la parte estimada (<campo>_est). */
const COVERAGE_LAYERS = [
    { id: 'prod', cat: 'agriculture', field: 'production', label: t('Cultivos · producción') },
    { id: 'area', cat: 'agriculture', field: 'area', label: t('Cultivos · superficie') },
    { id: 'heads', cat: 'livestock', field: 'heads', label: t('Ganado · cabezas') },
    { id: 'land', cat: 'landuse', field: 'total_land', label: t('Usos del suelo') },
    { id: 'exp', cat: 'trade', field: 'exports', label: t('Comercio · exportaciones') },
];

function _coverageAtlas(results) {
    const byCat = Object.fromEntries(results.map(r => [r.cat.id, r.data]));
    const names = new Set();
    Object.values(byCat.agriculture?.countries || {}).forEach(e => (e.topItems || []).forEach(i => names.add(i.name)));
    const trade = new Set();
    Object.values(byCat.trade?.countries || {}).forEach(e => ['exports', 'imports'].forEach(k => (e.topItems?.[k] || []).forEach(i => trade.add(i.name))));
    const live = byCat.livestock;
    const layers = COVERAGE_LAYERS.filter(l => byCat[l.cat]).map(l => {
        const d = byCat[l.cat];
        const years = d.years || [];
        let sv = 0, so = 0;
        const rows = Object.entries(d.countries || {}).map(([iso, e]) => {
            const v = e.totals?.[l.field] || [], est = e.totals?.[l.field + '_est'] || [];
            const cells = [];
            years.forEach((y, i) => {
                if (!_isFiniteValue(v[i])) return;
                const ev = _isFiniteValue(est[i]) ? Number(est[i]) : null;
                cells.push([y, ev]);
                if (ev != null) { sv += Math.abs(Number(v[i])); so += Math.abs(Number(v[i])) * (1 - ev / 100); }
            });
            return { iso, name: e.name || iso, cells };
        }).sort((a, b) => a.name.localeCompare(b.name, LOCALE));
        const la = d.regions?.latin_america?.totals || {};
        const strip = years.map((y, i) => [y, _isFiniteValue(la[l.field]?.[i]) ? (_isFiniteValue(la[l.field + '_est']?.[i]) ? Number(la[l.field + '_est'][i]) : null) : undefined]);
        return { ...l, years, rows, strip, obs: sv ? (so / sv) * 100 : null };
    });
    const y0 = Math.min(...layers.map(l => l.years[0])), y1 = Math.max(...layers.map(l => l.years[l.years.length - 1]));
    const span = y1 - y0 + 1;
    const cls = e => (e == null ? 'q-na' : e <= 0 ? 'q-src' : e >= 100 ? 'q-est' : 'q-mix');
    const cellsHtml = cells => cells.map(([y, e]) => `<i class="${cls(e)}" style="left:${((y - y0) / span) * 100}%;width:${100 / span}%"></i>`).join('');
    const ticks = [y0, 1900, 1950, 2000, y1].filter((v, i, a) => v >= y0 && v <= y1 && a.indexOf(v) === i);
    const axis = `<div class="cov-mx__eje"><span></span><span class="cov-mx__ejes">${ticks.map(t => `<b style="left:${((t - y0) / span) * 100}%">${t}</b>`).join('')}</span><span></span></div>`;
    const stripsHtml = layers.map(l => `<div class="cov-mx__f"><span class="cov-mx__k">${_escapeHtml(l.label)}</span><span class="cov-mx__tira">${cellsHtml(l.strip.filter(c => c[1] !== undefined))}</span><span class="cov-mx__v">${l.obs != null ? Math.round(l.obs) + ' %' : '&mdash;'}<small>${t('de fuente')}</small></span></div>`).join('');
    const matrixHtml = l => l.rows.map(r => `<div class="cov-mx__f cov-mx__f--pais"><span class="cov-mx__k">${_escapeHtml(r.name)}</span><span class="cov-mx__tira">${cellsHtml(r.cells)}</span><span class="cov-mx__v">${r.cells.length ? `${r.cells[0][0]}&ndash;${r.cells[r.cells.length - 1][0]}` : ''}</span></div>`).join('');
    const html = `
        <section class="cov-atlas">
            <header class="cov-atlas__cab">
                <div><p class="info-k">${t('El alcance de la base')}</p><h2 class="cov-atlas__t">${t('Qué hay, desde cuándo y cuánto es de fuente')}</h2></div>
                <p class="cov-ley"><span><i class="q-src"></i>${t('de fuente')}</span><span><i class="q-mix"></i>${t('en parte estimada')}</span><span><i class="q-est"></i>${t('estimada')}</span><span><i class="q-vacio"></i>${t('sin cifra')}</span></p>
            </header>
            <h3 class="cov-atlas__h">${t('América Latina, tema a tema')}</h3>
            <div class="cov-mx">${axis}${stripsHtml}</div>
            <div class="cov-atlas__bar">
                <h3 class="cov-atlas__h">${t('País a país')}</h3>
                <div class="cov-tabs" role="tablist">${layers.map((l, k) => `<button type="button" class="cov-tab${k === 0 ? ' on' : ''}" data-layer="${l.id}">${_escapeHtml(l.label)}</button>`).join('')}</div>
            </div>
            <div class="cov-mx" id="cov-matrix">${axis}${layers[0] ? matrixHtml(layers[0]) : ''}</div>
        </section>`;
    return { html, layers, axis, matrixHtml, nCrops: names.size, nTrade: trade.size,
        nSpecies: (live?.species || []).length, nAnimal: (live?.animal_products || []).length,
        obsCrops: layers.find(l => l.id === 'prod')?.obs ?? null };
}

function _wireCoverageAtlas(root, atlas) {
    root.querySelectorAll('.cov-tab').forEach(btn => btn.addEventListener('click', () => {
        const l = atlas.layers.find(x => x.id === btn.dataset.layer);
        if (!l) return;
        root.querySelectorAll('.cov-tab').forEach(b => b.classList.toggle('on', b === btn));
        const mx = root.querySelector('#cov-matrix');
        if (mx) mx.innerHTML = atlas.axis + atlas.matrixHtml(l);
    }));
}

function _buildCoverageCard(cat, data, span = null) {
    const entries = _indicatorEntries(cat);
    const dataRange = _formatRange(_dataYearRange(data));
    const countryCount = Object.keys(data?.countries || {}).length;
    const regionCount = Object.keys(data?.regions || {}).length;
    const source = CATEGORY_SOURCE_INFO[cat.id]?.sources || t('Fuente pendiente de documentar.');
    const rows = entries.map(entry => _coverageRow(entry, data));
    const s0 = span?.[0], s1 = span?.[1];
    const pos = y => (Number.isFinite(s0) && s1 > s0 ? ((y - s0) / (s1 - s0)) * 100 : 0);
    const bar = r => (Array.isArray(r.rangeRaw) && Number.isFinite(s0)
        ? `<span class="cov-bar" title="${_escapeHtml(r.range)}"><i style="left:${pos(r.rangeRaw[0])}%;width:${Math.max(0.8, pos(r.rangeRaw[1]) - pos(r.rangeRaw[0]))}%"></i></span>`
        : `<span class="cov-bar cov-bar--vacia" title="${t('Sin datos')}"></span>`);
    const rowHtml = rows.length
        ? rows.map(row => `
            <tr>
                <td class="cov-ind">${_escapeHtml(row.label)}</td>
                <td><div class="cov-anos"><b>${_escapeHtml(row.range)}</b>${bar(row)}</div></td>
                <td>${row.countries}</td>
                <td>${row.regions}</td>
                <td>${_fmtInt(row.observations)}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="5">${t('Sin indicadores activos.')}</td></tr>`;
    const axis = Number.isFinite(s0)
        ? `<span class="cov-eje" aria-hidden="true"><span>${s0}</span><span>${s1}</span></span>`
        : '';

    return `
        <article class="coverage-card cov-v2">
            <header class="cov-cab">
                <div>
                    <p class="cov-k">${entries.length === 1 ? t('{n} indicador', { n: entries.length }) : t('{n} indicadores', { n: entries.length })}</p>
                    <h2>${_escapeHtml(cat.label)}</h2>
                </div>
                <div class="cov-cifras">
                    <span><b>${dataRange}</b>${t('años')}</span>
                    <span><b>${countryCount}</b>${t('países')}</span>
                    <span><b>${regionCount}</b>${t('regiones')}</span>
                </div>
            </header>
            <table class="coverage-table cov-tabla">
                <thead>
                    <tr>
                        <th>${t('Indicador')}</th>
                        <th><div class="cov-anos"><b>${t('Años con dato')}</b>${axis}</div></th>
                        <th>${t('Países')}</th>
                        <th>${t('Regiones')}</th>
                        <th>${t('Casillas')}</th>
                    </tr>
                </thead>
                <tbody>${rowHtml}</tbody>
            </table>
        </article>
    `;
}

function _buildSubnationalCoverageCard(subData) {
    if (!subData?.countries) {
        return `
            <article class="coverage-card">
                <div class="coverage-card-header">
                    <div>
                        <h2>${t('Subnacional')}</h2>
                        <p>${t('Sin datos subnacionales cargados')}</p>
                    </div>
                    <span class="coverage-pill">admin1</span>
                </div>
            </article>
        `;
    }

    const fieldLabels = {
        production: t('Producción'),
        area: t('Superficie'),
        value_GJ: t('Producción (GJ)'),
        yield: t('Rendimiento'),
    };
    const fields = new Set();
    Object.values(subData.countries || {}).forEach(country => {
        Object.values(country.admin1 || {}).forEach(admin => {
            Object.keys(admin.totals || {}).forEach(field => fields.add(field));
        });
    });
    const countryCount = Object.keys(subData.countries || {}).length;
    const adminCount = Object.values(subData.countries || {})
        .reduce((sum, country) => sum + Object.keys(country.admin1 || {}).length, 0);
    const rows = [...fields].sort().map(field => {
        const cov = _scanAdminCoverage(subData, field);
        return `
            <tr>
                <td>${fieldLabels[field] || _escapeHtml(field)}</td>
                <td>${_formatRange(cov.range)}</td>
                <td>${cov.countries}</td>
                <td>${t('{n} uds.', { n: cov.admins })}</td>
                <td>${_fmtInt(cov.observations)}</td>
            </tr>
        `;
    }).join('');

    return `
        <article class="coverage-card coverage-card-subnational">
            <div class="coverage-card-header">
                <div>
                    <h2>${t('Subnacional')}</h2>
                    <p>${t('{r} - {c} países - {a} unidades admin1', { r: _formatRange(_dataYearRange(subData)), c: countryCount, a: adminCount })}</p>
                </div>
                <span class="coverage-pill">admin1</span>
            </div>
            <div class="coverage-source">${t('Cobertura territorial desagregada disponible en los JSON subnacionales del visor.')}</div>
            <table class="coverage-table">
                <thead>
                    <tr>
                        <th>${t('Variable')}</th>
                        <th>${t('Años')}</th>
                        <th>${t('Países')}</th>
                        <th>${t('Unidades')}</th>
                        <th>${t('Obs.')}</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </article>
    `;
}

function _indicatorEntries(cat) {
    return (cat.indicatorGroups || []).flatMap(group => (
        (group.indicators || [])
            .filter(ind => ind.enabled)
            .map(ind => ({ group, ind, cat }))
    ));
}

function _coverageRow(entry, data) {
    const field = entry.ind.dataField || entry.ind.id;
    const country = _scanEntityCoverage(data?.countries, data?.years, field);
    const region = _scanEntityCoverage(data?.regions, data?.years, field);
    const range = _mergeCoverageRanges([country.range, region.range]);
    const groupLabel = entry.group?.label || '';
    const indicatorLabel = entry.ind?.label || field;
    const label = groupLabel && groupLabel !== indicatorLabel
        ? `${groupLabel} - ${indicatorLabel}`
        : indicatorLabel;

    return {
        label,
        range: _formatRange(range),
        rangeRaw: range,
        countries: country.entities,
        regions: region.entities,
        observations: country.observations + region.observations,
    };
}

function _scanEntityCoverage(entities, years = [], field) {
    const out = { entities: 0, observations: 0, range: null };
    if (!entities || !field) return out;
    let first = Infinity;
    let last = -Infinity;

    Object.values(entities).forEach(entity => {
        const series = entity?.totals?.[field];
        if (!Array.isArray(series)) return;
        let hasData = false;
        series.forEach((value, index) => {
            if (!_isFiniteValue(value)) return;
            const year = years[index];
            if (year == null) return;
            hasData = true;
            out.observations += 1;
            first = Math.min(first, year);
            last = Math.max(last, year);
        });
        if (hasData) out.entities += 1;
    });

    out.range = first === Infinity ? null : [first, last];
    return out;
}

function _scanAdminCoverage(subData, field) {
    const out = { countries: 0, admins: 0, observations: 0, range: null };
    let first = Infinity;
    let last = -Infinity;
    Object.values(subData?.countries || {}).forEach(country => {
        let countryHasData = false;
        Object.values(country.admin1 || {}).forEach(admin => {
            const series = admin?.totals?.[field];
            if (!Array.isArray(series)) return;
            let adminHasData = false;
            series.forEach((value, index) => {
                if (!_isFiniteValue(value)) return;
                const year = subData.years?.[index];
                if (year == null) return;
                adminHasData = true;
                countryHasData = true;
                out.observations += 1;
                first = Math.min(first, year);
                last = Math.max(last, year);
            });
            if (adminHasData) out.admins += 1;
        });
        if (countryHasData) out.countries += 1;
    });
    out.range = first === Infinity ? null : [first, last];
    return out;
}

function _dataYearRange(data) {
    const years = data?.years || [];
    if (!years.length) return null;
    return [years[0], years[years.length - 1]];
}

function _mergeCoverageRanges(ranges) {
    const valid = (ranges || []).filter(range => Array.isArray(range) && range.length === 2);
    if (!valid.length) return null;
    return [
        Math.min(...valid.map(range => Number(range[0]))),
        Math.max(...valid.map(range => Number(range[1]))),
    ];
}

function _formatRange(range) {
    if (!Array.isArray(range) || range.length !== 2) return t('Sin datos');
    if (range[0] === range[1]) return String(range[0]);
    return `${range[0]}-${range[1]}`;
}

function _isFiniteValue(value) {
    return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

function _fmtInt(value) {
    return new Intl.NumberFormat(LOCALE).format(value || 0);
}

function _escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* -----------------------------------------------
   Sidebar (App Categories)
   ----------------------------------------------- */
function _buildSidebar() {
    const container = document.getElementById('sidebar');
    if (!container) return;
    container.innerHTML = '';

    const meta = DataLoader.getMetadata();
    let i = 0;
    const tile = (cls, label, title, iconInner) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = cls;
        btn.style.setProperty('--i', i++);
        btn.title = title;
        btn.innerHTML = `<svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true">${iconInner}</svg><span class="sb-label">${label}</span>`;
        return btn;
    };

    const grid = document.createElement('div');
    grid.className = 'v5-tiles';
    _orderedCategories(meta).forEach(cat => {
        if (!cat.enabled) return;
        const btn = tile('sb-btn' + (_isCategorySidebarActive(cat.id) ? ' active' : ''),
            cat.sidebarLabel || cat.label, cat.label, CATEGORY_ICONS[cat.icon] || '');
        btn.dataset.category = cat.id;
        btn.setAttribute('aria-pressed', String(_isCategorySidebarActive(cat.id)));
        btn.addEventListener('click', () => {
            const sameCategory = State.get('activeCategory') === cat.id;
            if (!sameCategory) State.set('activeCategory', cat.id);
            if (['country', 'about', 'wiki'].includes(State.get('activeView'))) {
                State.set('activeView', 'map');
            }
            _setSubPanelOpen(true);
            _updateSidebarActiveState();
            _hideRailPeek();
        });
        btn.addEventListener('mouseenter', () => _showRailPeek(cat, btn));
        btn.addEventListener('focus', () => _showRailPeek(cat, btn));
        btn.addEventListener('mouseleave', _hideRailPeek);
        btn.addEventListener('blur', _hideRailPeek);
        _bindTileGlow(btn);
        grid.appendChild(btn);
    });
    container.appendChild(grid);

    // Analisis: el perfil de pais no es un tema, es otra manera de mirar los datos
    const k = document.createElement('p');
    k.className = 'v5-rail__k v5-rail__k--sec';
    k.textContent = t('Análisis');
    container.appendChild(k);
    const grid2 = document.createElement('div');
    grid2.className = 'v5-tiles';
    const countryBtn = tile('sb-btn sb-view-btn sb-country-profile-btn'
        + (State.get('activeView') === 'country' ? ' active' : ''),
        t('Perfil de país'), t('Ficha de un país: todos sus temas de un vistazo'), _countryProfileIconInner());
    countryBtn.dataset.view = 'country';
    _bindTileGlow(countryBtn);
    countryBtn.addEventListener('click', () => {
        if (State.get('geoLevel') !== 'country') State.set('geoLevel', 'country');
        if (State.get('activeView') !== 'country') State.set('activeView', 'country');
        _updateSidebarActiveState();
    });
    grid2.appendChild(countryBtn);
    container.appendChild(grid2);

    // Metodologia (Juan, 1-dic-2026: «mejor llamar metodología y meter en otro sitio que no sea análisis»):
    // bloque propio al pie de la barra, país a país: fuentes, deduplicación y relleno de huecos.
    const k3 = document.createElement('p');
    k3.className = 'v5-rail__k v5-rail__k--sec';
    k3.textContent = t('Cómo se hizo');
    const wikiBtn = tile('sb-btn sb-view-btn sb-metodo-btn' + (State.get('activeView') === 'wiki' ? ' active' : ''),
        t('Metodología'), t('País a país: fuentes, deduplicación y relleno de huecos, con ejemplos de dónde sale cada cifra'),
        '<path d="M5 4.5h9.5L19 9v10.5H5z" stroke="currentColor" stroke-width="1.6"/><path d="M14.5 4.5V9H19" stroke="currentColor" stroke-width="1.5"/><path d="M8 13h8M8 16.5h5" stroke="currentColor" stroke-width="1.5"/>');
    wikiBtn.dataset.view = 'wiki';
    wikiBtn.addEventListener('click', () => {
        if (State.get('activeView') !== 'wiki') State.set('activeView', 'wiki');
        _updateSidebarActiveState();
    });
    _bindTileGlow(wikiBtn);
    const wrap3 = document.createElement('div');
    wrap3.className = 'v5-metodo';
    wrap3.append(k3, wikiBtn);
    container.appendChild(wrap3);

    // La cabecera se oculta en Info y en Perfil de país: en esas vistas el selector de idioma sale al pie de la barra.
    const langRail = document.createElement('div');
    langRail.className = 'v5-rail__lang';
    langRail.innerHTML = selectorIdiomaHTML();
    container.appendChild(langRail);
}

/* Selector de idioma ES · EN en la cabecera del visor (i18n.js lo pinta y lo engancha; recarga conservando el #). */
function _buildLangSwitch() {
    // Juan (1-dic-2026): «lo de ES EN sale a veces sí y otras no» → un solo sitio, al pie de la barra izquierda
    _bindEquipo();
    if (!_buildLangSwitch.done) { _buildLangSwitch.done = true; engancharIdioma(document); }
}

/* Equipo (Juan: «no me destaques… algo más chulo e interactivo»): lámina de retratos iguales; al pasar el ratón el
   retrato toma color y se inclina hacia el puntero, los demás se atenúan (CSS) */
function _bindEquipo() {
    const lam = document.getElementById('eq-lamina');
    if (!lam || lam.dataset.ok) return;
    lam.dataset.ok = '1';
    lam.querySelectorAll('.eq').forEach(f => {
        f.addEventListener('pointermove', e => {
            const r = f.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
            f.style.setProperty('--rx', `${(-y * 7).toFixed(2)}deg`);
            f.style.setProperty('--ry', `${(x * 9).toFixed(2)}deg`);
            f.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
            f.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
        });
        f.addEventListener('pointerleave', () => { f.style.removeProperty('--rx'); f.style.removeProperty('--ry'); });
    });
}

function _defaultIndicator(cat, consume) {
    const all = (cat.indicatorGroups || []).flatMap(g => g.indicators || []).filter(i => i.enabled);
    const pend = _pendingInd && _pendingInd.cat === cat.id ? all.find(i => i.id === _pendingInd.id) : null;
    if (consume) _pendingInd = null;
    return pend || cat.indicatorGroups[0].indicators.find(i => i.enabled);
}

/* Vista previa de un tema al pasar por su baldosa (Juan, 1-dic-2026: «que salga más interactivo si pasas encima»):
   el tema con sus grupos e indicadores, que se pueden elegir desde ahí. Sin cifras: solo lo que dice metadata. */
let _peekTimer = null;
function _railPeekEl() {
    let el = document.getElementById('v5-peek');
    if (!el) {
        el = document.createElement('div');
        el.id = 'v5-peek';
        el.className = 'v5-peek';
        el.hidden = true;
        el.addEventListener('mouseenter', () => clearTimeout(_peekTimer));
        el.addEventListener('mouseleave', _hideRailPeek);
        document.body.appendChild(el);
    }
    return el;
}
function _hideRailPeek() {
    clearTimeout(_peekTimer);
    _peekTimer = setTimeout(() => {
        const el = document.getElementById('v5-peek');
        if (el) { el.classList.remove('is-on'); el.hidden = true; }
        document.querySelectorAll('.sb-btn.is-peek').forEach(b => b.classList.remove('is-peek'));
    }, 140);
}
function _showRailPeek(cat, btn) {
    if (_isNarrowViewport()) return;
    // el tema abierto ya enseña sus indicadores en la columna: su vista previa no añade nada (regla de botones)
    if (State.get('activeCategory') === cat.id && !['country', 'about', 'wiki'].includes(State.get('activeView'))
        && !document.getElementById('v5-sub')?.classList.contains('is-folded')) { _hideRailPeek(); return; }
    clearTimeout(_peekTimer);
    const el = _railPeekEl();
    const groups = (cat.indicatorGroups || [])
        .map(g => ({ ...g, indicators: (g.indicators || []).filter(i => i.enabled) }))
        .filter(g => g.indicators.length);
    const n = groups.reduce((s, g) => s + g.indicators.length, 0);
    const activo = State.get('activeCategory') === cat.id ? State.get('activeIndicator') : null;
    el.innerHTML = `
        <p class="v5-peek__k">${t('Estadísticas')} · ${n === 1 ? t('{n} indicador', { n }) : t('{n} indicadores', { n })}</p>
        <p class="v5-peek__t">${_escapeHtml(cat.label)}</p>
        ${CATEGORY_LEADS[cat.id] ? `<p class="v5-peek__l">${_escapeHtml(CATEGORY_LEADS[cat.id])}</p>` : ''}
        <div class="v5-peek__gs">${groups.map((g, gi) => `
            <div class="v5-peek__g" style="--i:${gi}">
                ${groups.length > 1 && g.indicators.length > 1 ? `<span class="v5-peek__gt">${_escapeHtml(g.label)}</span>` : ''}
                ${g.indicators.map(ind => `<button type="button" class="v5-peek__i${ind.id === activo ? ' on' : ''}" data-ind="${_escapeHtml(ind.id)}">${_escapeHtml(groups.length > 1 && g.indicators.length > 1 ? ind.label : _indicatorDisplayLabel(cat, g, ind))}</button>`).join('')}
            </div>`).join('')}</div>`;
    el.querySelectorAll('.v5-peek__i').forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.ind;
        if (State.get('activeCategory') === cat.id) {
            if (State.get('activeIndicator') !== id) State.set('activeIndicator', id);
        } else {
            _pendingInd = { cat: cat.id, id };
            State.set('activeCategory', cat.id);
        }
        if (['country', 'about', 'wiki'].includes(State.get('activeView'))) State.set('activeView', 'map');
        _setSubPanelOpen(true);
        _updateSidebarActiveState();
        el.classList.remove('is-on'); el.hidden = true;
    }));
    const r = btn.getBoundingClientRect();
    el.hidden = false;
    el.style.left = `${r.right + 10}px`;
    el.style.top = `${Math.max(10, Math.min(r.top - 6, window.innerHeight - el.offsetHeight - 10))}px`;
    el.style.setProperty('--ay', `${r.top + r.height / 2 - parseFloat(el.style.top)}px`);
    document.querySelectorAll('.sb-btn.is-peek').forEach(b => b.classList.remove('is-peek'));
    btn.classList.add('is-peek');
    el.classList.remove('is-on'); void el.offsetWidth; el.classList.add('is-on');
}
function _bindTileGlow(btn) {
    btn.addEventListener('pointermove', ev => {
        const r = btn.getBoundingClientRect();
        btn.style.setProperty('--mx', `${((ev.clientX - r.left) / r.width) * 100}%`);
        btn.style.setProperty('--my', `${((ev.clientY - r.top) / r.height) * 100}%`);
        btn.style.setProperty('--rx', `${((ev.clientY - r.top) / r.height - .5) * -8}deg`);
        btn.style.setProperty('--ry', `${((ev.clientX - r.left) / r.width - .5) * 8}deg`);
    });
    btn.addEventListener('pointerleave', () => { btn.style.removeProperty('--rx'); btn.style.removeProperty('--ry'); });
}

/* Al pasar por un indicador de la columna: su serie de América Latina en miniatura (la misma que la cabecera del
   mapa; suma de países, o agregado declarado en los ratios). Solo si la serie existe. */
function _indPeek(btn, cat) {
    if (btn.querySelector('.v5-ind__spark') || State.get('activeCategory') !== cat.id) return;
    const ind = (cat.indicatorGroups || []).flatMap(g => g.indicators || []).find(i => i.id === btn.dataset.ind);
    if (!ind || !ind.dataField || ind.id?.startsWith('bilateral_') || _isBalanceIndicator(ind)) return;
    let serie = [];
    try { serie = DataLoader.getTimeSeries('latin_america', ind.dataField, 'region') || []; } catch (e) { serie = []; }
    serie = serie.filter(d => Number.isFinite(d.value));
    if (serie.length < 2) return;
    const W = 200, H = 34;
    const x = d3.scaleLinear().domain(d3.extent(serie, d => d.year)).range([1, W - 1]);
    const y = d3.scaleLinear().domain([0, d3.max(serie, d => d.value) || 1]).range([H - 2, 3]);
    const line = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveMonotoneX);
    const area = d3.area().x(d => x(d.year)).y0(H - 1).y1(d => y(d.value)).curve(d3.curveMonotoneX);
    const ult = serie[serie.length - 1];
    const val = _isRatioIndicator(ind) ? ult.value.toLocaleString(LOCALE, { maximumFractionDigits: 2 }) : fmt(ult.value);
    const box = document.createElement('span');
    box.className = 'v5-ind__spark';
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="a" d="${area(serie)}"/><path class="l" d="${line(serie)}" pathLength="1"/></svg>
        <span class="v5-ind__sv">${t('América Latina')} ${ult.year}: <b>${_escapeHtml(val)}</b></span>`;
    btn.appendChild(box);
}

function _isCategorySidebarActive(catId) {
    const view = State.get('activeView');
    return State.get('activeCategory') === catId && !['country', 'about', 'wiki'].includes(view);
}

function _updateSidebarActiveState() {
    document.querySelectorAll('#sidebar .sb-btn[data-category]').forEach(btn => {
        const on = _isCategorySidebarActive(btn.dataset.category);
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('#sidebar .sb-view-btn[data-view]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === State.get('activeView'));
    });
}

/**
 * Determine which view tabs are available given the current geo context.
 */
function _getAvailableViews() {
    const geoLevel = State.get('geoLevel');
    const catId = State.get('activeCategory');
    const meta = DataLoader.getMetadata();
    const indMeta = _getActiveIndicator(meta);

    // Composicion (treemap) solo si el tema se desglosa en productos y el indicador se puede sumar:
    // un treemap de rendimientos o de balanzas con signo no significa nada.
    const hasItemData = (catId === 'agriculture' || catId === 'trade' || catId === 'livestock' || catId === 'labor');
    const canCompose = hasItemData && !_isNonAdditiveIndicator(indMeta);

    const ind = State.get('activeIndicator');
    if (ind?.startsWith('bilateral_')) {
        return ['bilateral', 'trend', 'treemap', 'table'];
    }

    if (geoLevel === 'subnational') {
        return ['map', 'trend', 'ranking', 'table'];
    }

    const views = ['map', 'trend'];
    if (canCompose) views.push('treemap');
    views.push('ranking');
    views.push('table');
    return views;
}


function _buildTopViews() {
    document.querySelector('.top-nav')?.remove();
    const container = document.getElementById('view-switcher');
    if (!container) return;
    container.innerHTML = '';

    const available = _getAvailableViews();
    const activeView = State.get('activeView');
    // Si la vista activa no existe para este indicador, se pasa a la primera que si
    // (el perfil de pais y la ficha de info no son vistas de esta barra).
    if (!available.includes(activeView) && !['country', 'about', 'wiki'].includes(activeView)) {
        State.set('activeView', available[0]);
    }

    const pill = document.createElement('span');
    pill.className = 'v5-vw-pill';
    pill.setAttribute('aria-hidden', 'true');
    container.appendChild(pill);

    // Regla de Juan: solo se ensenan los botones que tienen sentido aqui; nada de botones apagados.
    _VIEW_ORDER.filter(id => available.includes(id)).forEach(id => {
        const btn = document.createElement('button');
        btn.className = 'vw-btn' + (id === State.get('activeView') ? ' active' : '');
        btn.dataset.view = id;
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(id === State.get('activeView')));
        btn.innerHTML = `${_viewIconSvg(id)}<span class="vw-btn__t">${_VIEW_LABELS[id]}</span>`;
        btn.title = _VIEW_LABELS[id];
        btn.addEventListener('click', () => {
            if (State.get('activeView') === id) return;
            State.set('activeView', id);
            _updateActiveViewButton(id);
        });
        container.appendChild(btn);
    });
    requestAnimationFrame(() => _moveViewPill(false));
}

function _moveViewPill(animate = true) {
    const container = document.getElementById('view-switcher');
    const pill = container?.querySelector('.v5-vw-pill');
    if (!pill) return;
    const active = container.querySelector('.vw-btn.active');
    if (!active) { pill.style.opacity = '0'; return; }
    if (!animate) pill.style.transition = 'none';
    pill.style.opacity = '1';
    pill.style.width = active.offsetWidth + 'px';
    pill.style.transform = `translateX(${active.offsetLeft}px)`;
    if (!animate) requestAnimationFrame(() => { pill.style.transition = ''; });
}

function _updateActiveViewButton(viewId) {
    document.querySelectorAll('.top-view-btn, .vw-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.view === viewId);
        b.setAttribute?.('aria-selected', String(b.dataset.view === viewId));
    });
    _moveViewPill(true);
    _updateSidebarActiveState();
}

function _countryProfileIconInner() {
    return '<path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M5 20c2.1-1 4.4-1.5 7-1.5s4.9.5 7 1.5" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>';
}

function _viewIconSvg(viewId) {
    if (viewId === 'treemap') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    if (viewId === 'bilateral') return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 12h18M12 3c-2.5 2.5-4 5-4 9s1.5 6.5 4 9M12 3c2.5 2.5 4 5 4 9s-1.5 6.5-4 9" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
    if (viewId === 'map') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5l5-2 6 2 5-2v15l-5 2-6-2-5 2v-15z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 3.5v15M15 5.5v15" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><path d="M6.2 15.8c1.9-1.7 3.8-2 5.7-.9 2.2 1.2 4.1.8 5.9-1.1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.9" cy="7.4" r="1.35" fill="currentColor"/></svg>';
    if (viewId === 'trend') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l4-5 4 3 8-10" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (viewId === 'country') return `<svg viewBox="0 0 24 24" aria-hidden="true">${_countryProfileIconInner()}</svg>`;
    if (viewId === 'ranking') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h12M4 13h8M4 18h14" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
    if (viewId === 'table') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 10h18M3 15h18M3 20h18M8 5v15M14 5v15" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
}

function _clearMapLegend() {
    const legend = document.getElementById('map-legend');
    if (legend) legend.innerHTML = '';
}

/* -----------------------------------------------
   Query bar dropdowns (category + indicator)
   ----------------------------------------------- */
function _buildIndicatorPanel(meta) {
    _buildCategoryDropdown(meta);
    _updateQueryBarLabels(meta);
}

var _catDropdownInit = false;
function _buildCategoryDropdown(meta) {
    const dropdown = document.getElementById('query-cat-dropdown');
    dropdown.innerHTML = '';

    _orderedCategories(meta).forEach(cat => {
        if (!cat.enabled) return;
        const item = document.createElement('button');
        item.className = 'query-dropdown-item' + (cat.id === State.get('activeCategory') ? ' active' : '');
        item.innerHTML = `<svg viewBox="0 0 24 24">${CATEGORY_ICONS[cat.icon] || CATEGORY_ICONS.agriculture}</svg> ${cat.label}`;
        item.addEventListener('click', () => {
            State.set('activeCategory', cat.id);
            if (State.get('activeView') === 'country' || State.get('activeView') === 'about') {
                State.set('activeView', 'map');
            }
            _updateSidebarActiveState();
            dropdown.querySelectorAll('.query-dropdown-item').forEach(el => el.classList.remove('active'));
            item.classList.add('active');
            dropdown.classList.remove('open');
        });
        dropdown.appendChild(item);
    });

    const catBtn = document.getElementById('query-cat');
    catBtn?.setAttribute('aria-disabled', 'true');
    catBtn?.setAttribute('tabindex', '-1');

    // The top bar is a compact title; category changes live in the sidebar.
    if (!_catDropdownInit) {
        _catDropdownInit = true;
        catBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            dropdown.classList.remove('open');
        });
    }
}

function _buildIndicatorDropdown(meta) {
    const dropdown = document.getElementById('query-ind-dropdown');
    dropdown.innerHTML = '';

    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat || !cat.indicatorGroups) return;

    // Flatten all indicators - group headers only if multiple groups exist
    const totalIndicators = cat.indicatorGroups.reduce((n, g) => n + g.indicators.filter(i => i.enabled).length, 0);
    const showHeaders = cat.indicatorGroups.length > 1 && totalIndicators > cat.indicatorGroups.length;

    cat.indicatorGroups.forEach(group => {
        if (showHeaders) {
            const header = document.createElement('div');
            header.style.cssText = 'padding:6px 12px 2px;font-size:10px;color:var(--c-text-3);text-transform:uppercase;letter-spacing:0.5px';
            header.textContent = group.label;
            dropdown.appendChild(header);
        }
        group.indicators.forEach(ind => {
            if (!ind.enabled) return;
            const item = document.createElement('button');
            item.className = 'query-dropdown-item' + (ind.id === State.get('activeIndicator') ? ' active' : '');
            item.textContent = ind.label;
            item.addEventListener('click', () => {
                State.set('activeIndicator', ind.id);
                dropdown.querySelectorAll('.query-dropdown-item').forEach(el => el.classList.remove('active'));
                item.classList.add('active');
                dropdown.classList.remove('open');
                _updateQueryBarLabels(meta);
            });
            dropdown.appendChild(item);
        });
    });

    // Toggle dropdown on click
    const btn = document.getElementById('query-ind');
    // Remove old listeners by cloning
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('query-cat-dropdown').classList.remove('open');
        dropdown.classList.toggle('open');
    });
}

function _indicatorDisplayLabel(cat, group, ind) {
    const label = ind?.label || '';
    const groupLabel = group?.label || '';
    if (!label || !groupLabel || (cat?.indicatorGroups || []).length <= 1) return label;

    const normGroup = _normalizeLabelForCompare(groupLabel);
    const normLabel = _normalizeLabelForCompare(label);
    const stemGroup = normGroup.replace(/s$/, '');
    const stemLabel = normLabel.replace(/s$/, '');
    if (!normGroup || normGroup === normLabel || stemGroup === stemLabel || normLabel.startsWith(`${normGroup} `)) {
        return label;
    }
    return `${groupLabel} - ${label}`;
}

function _normalizeLabelForCompare(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/gi, ' ')
        .trim()
        .toLowerCase();
}

function _updateQueryBarLabels(meta) {
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    const catLabel = document.getElementById('category-label');
    const indLabel = document.getElementById('indicator-label');
    const catIcon = document.getElementById('query-cat-icon');
    _updateFooterSource(cat?.id);

    if (cat) {
        if (catLabel) catLabel.textContent = cat.label;
        if (catIcon) catIcon.innerHTML = CATEGORY_ICONS[cat.icon] || CATEGORY_ICONS.agriculture;
    }

    if (cat && indLabel) {
        // Build rich breadcrumb: Indicator - Product - Unit
        const parts = [];
        let found = false;
        for (const group of (cat.indicatorGroups || [])) {
            for (const ind of group.indicators) {
                if (ind.id === State.get('activeIndicator')) {
                    parts.push(ind.label);
                    found = true;
                    break;
                }
            }
            if (found) break;
        }
        const selectedItems = _getSelectedItems();
        const cropCat = State.get('cropCategory');
        if (selectedItems.length === 1) parts.push(shortItemLabel(selectedItems[0]));
        else if (selectedItems.length > 1) {
            const facet = ITEM_FACET_LABEL[cat.id] || 'producto';
            const nSel = selectedItems.length;
            parts.push(facet === 'especie' ? t('{n} especies', { n: nSel })
                : facet === 'uso' ? t('{n} usos', { n: nSel })
                : facet === 'tipo' ? t('{n} tipos', { n: nSel })
                : t('{n} productos', { n: nSel }));
        }
        else if (cropCat !== 'all') parts.push(cropCat);

        const activeUnit = State.get('activeUnit');
        if (activeUnit === 'GJ') parts.push('GJ');

        indLabel.textContent = parts.join(' · ');
    }

    _updateMapCaption(meta);
    _buildSubPanel(meta);
    _updateHeadMeta(meta);

    const infoBtn = document.getElementById('btn-indicator-info');
    const activeInd = _getActiveIndicator(meta);
    if (infoBtn && cat && activeInd) {
        const activeGroup = _getActiveIndicatorGroupMeta(meta);
        const label = [cat.label, _indicatorDisplayLabel(cat, activeGroup, activeInd)].filter(Boolean).join(' - ');
        infoBtn.dataset.info = _indicatorInfoSummary(meta);
        infoBtn.removeAttribute('title');
        infoBtn.classList.remove('open');
        infoBtn.setAttribute('aria-label', t('Informacion del indicador: {label}', { label }));
    }
}

/* -----------------------------------------------
   v2 (1-dic-2026): columna de indicadores del tema y linea de cabecera
   ----------------------------------------------- */


function _indicatorYearSpan(catId, ind) {
    if (!ind) return null;
    const key = `${catId}|${ind.id}|${State.get('geoLevel')}|${catId === 'trade' ? (DataLoader.getTradeBase() || '') : ''}`;
    if (_spanCache.has(key)) return _spanCache.get(key);
    let span = null;
    try {
        if (ind.id?.startsWith('bilateral_')) {
            const ys = DataLoader.getBilateralYears?.() || [];
            if (ys.length) span = [ys[0], ys[ys.length - 1]];
        } else if (State.get('activeCategory') === catId && ind.dataField) {
            let lo = Infinity, hi = -Infinity;
            for (const code of DataLoader.getCountryCodes() || []) {
                const ts = DataLoader.getTimeSeries(code, ind.dataField, 'country');
                if (!ts.length) continue;
                lo = Math.min(lo, ts[0].year);
                hi = Math.max(hi, ts[ts.length - 1].year);
            }
            if (Number.isFinite(lo)) span = [lo, hi];
        }
    } catch (e) { span = null; }
    if (span) _spanCache.set(key, span);
    return span;
}

function _buildSubPanel(meta) {
    meta = meta || DataLoader.getMetadata();
    const body = document.getElementById('v5-sub-body');
    if (!body || !meta) return;
    const catId = State.get('activeCategory');
    const cat = meta.categories.find(c => c.id === catId);
    if (!cat) return;
    const changed = _subPanelCat !== catId;
    _subPanelCat = catId;

    const title = document.getElementById('v5-sub-title');
    const lead = document.getElementById('v5-sub-lead');
    if (title) title.textContent = cat.label;
    if (lead) lead.textContent = CATEGORY_LEADS[catId] || '';

    const groups = (cat.indicatorGroups || [])
        .map(g => ({ ...g, indicators: (g.indicators || []).filter(i => i.enabled) }))
        .filter(g => g.indicators.length);
    const flat = groups.every(g => g.indicators.length === 1);
    const active = State.get('activeIndicator');
    const span = (ind) => {
        const sp = _indicatorYearSpan(catId, ind);
        return sp ? `${sp[0]}–${sp[1]}` : '';
    };
    const row = (ind, label) => `
        <button type="button" class="v5-ind${ind.id === active ? ' active' : ''}" data-ind="${_escapeHtml(ind.id)}" aria-pressed="${ind.id === active}">
            <span class="v5-ind__t">${_escapeHtml(label)}</span>
            <span class="v5-ind__u">${_escapeHtml(_indicatorUnitLabel(cat, ind) || '')}</span>
            <span class="v5-ind__y">${span(ind)}</span>
        </button>`;

    let html = `<h3 class="v5-sec__h">${t('Indicadores')}</h3>`;
    if (flat) {
        html += `<div class="v5-grp v5-grp--flat" style="--i:0">${groups.map(g => row(g.indicators[0], _indicatorDisplayLabel(cat, g, g.indicators[0]))).join('')}</div>`;
    } else {
        html += groups.map((g, gi) => {
            const st = GROUP_STYLE[g.id];
            const units = [...new Set(g.indicators.map(ind => _indicatorUnitLabel(cat, ind)).filter(Boolean))];
            // Comercio directo con dos bases: dos pastillas que se pulsan, solo con un indicador del directo
            // activo (en el bilateral no cambiarian nada: regla de botones)
            const bases = g.id === 'trade_direct' && g.indicators.some(i => i.id === active) ? _tradeBasePills(cat) : null;
            const pills = bases
                ? bases.map(b => `<button type="button" class="v5-grp__unit v5-grp__unit--base${b.active ? ' on' : ''}" data-base="${_escapeHtml(b.id)}" aria-pressed="${b.active}">${_escapeHtml(b.label)}</button>`).join('')
                : units.map(u => `<span class="v5-grp__unit">${_escapeHtml(u)}</span>`).join('');
            const extra = st ? `
                <p class="v5-grp__what">${_escapeHtml(st.what)}${pills}</p>` : '';
            return `
            <section class="v5-grp${st ? ` v5-grp--${st.tone}` : ''}${g.indicators.some(i => i.id === active) ? ' has-active' : ''}" style="--i:${gi}">
                <header class="v5-grp__cab">${st ? `<span class="v5-grp__ico">${st.icon}</span>` : ''}<span class="v5-grp__t">${_escapeHtml(g.label)}</span></header>
                ${extra}
                ${g.indicators.map(ind => row(ind, ind.label)).join('')}
            </section>`;
        }).join('');
    }
    // Juan (1-dic-2026): «no lo de fuente ni cómo se mide, ni ahí ni en ningún sitio»; eso vive en Metodología

    body.innerHTML = html;
    if (changed) {
        const cab = document.querySelector('#v5-sub .v5-sub__cab');
        [body, cab].forEach(el => {
            if (!el) return;
            el.classList.remove('v5-enter');
            void el.offsetWidth;   // reinicia la animacion de entrada
            el.classList.add('v5-enter');
        });
    }
    body.querySelectorAll('.v5-grp__unit--base').forEach(btn => btn.addEventListener('click', () => _chooseTradeBase(btn.dataset.base, meta)));
    body.querySelectorAll('.v5-ind').forEach(btn => btn.addEventListener('mouseenter', () => _indPeek(btn, cat)));
    body.querySelectorAll('.v5-ind').forEach(btn => btn.addEventListener('click', () => {
        const id = btn.dataset.ind;
        if (State.get('activeIndicator') === id) return;
        State.set('activeIndicator', id);
        _updateQueryBarLabels(meta);
        if (_isNarrowViewport()) _setSubPanelOpen(false);
    }));
}

/* Bases del comercio directo (toneladas de producto / de equivalente primario). Solo si la categoria las declara
   (metadata.json > bases) y los datos cargados las traen; si no, no se pinta nada. */
function _tradeBasePills(cat) {
    if (cat?.id !== 'trade' || !Array.isArray(cat.bases) || cat.bases.length < 2) return null;
    const have = DataLoader.getTradeBases();
    if (have.length < 2) return null;
    const act = DataLoader.getTradeBase();
    const list = cat.bases.filter(b => have.includes(b.id));
    return list.length > 1 ? list.map(b => ({ id: b.id, label: b.label, active: b.id === act })) : null;
}

function _tradeBaseLabel(cat) {
    const act = DataLoader.getTradeBase();
    if (!act || !Array.isArray(cat?.bases)) return '';
    return cat.bases.find(b => b.id === act)?.label || '';
}

function _chooseTradeBase(id, meta) {
    meta = meta || DataLoader.getMetadata();
    if (!id || DataLoader.getTradeBase() === id) return;
    DataLoader.setTradeBase(id);
    // en el estado (y en el enlace) solo si no es la base por defecto
    State.set('tradeBase', id === DataLoader.getTradeBaseDefault() ? null : id);
    _spanCache.clear();
    // un producto elegido que no existe en la otra base se quita (los nombres de cada base son los suyos)
    const names = new Set(DataLoader.getItemNames('latin_america', 'exports', 'region'));
    const keep = _getSelectedItems().filter(n => names.has(n));
    if (keep.length !== _getSelectedItems().length) _setSelectedItems(keep);
    _updateYearRangeFromData();
    _updateQueryBarLabels(meta);
    _buildRPProducts();
    _buildRPTerritories();
    _updateAllViews();
    _updateMapHeadline();
}

function _updateHeadMeta(meta) {
    meta = meta || DataLoader.getMetadata();
    const cat = meta?.categories?.find(c => c.id === State.get('activeCategory'));
    const ind = _getActiveIndicator(meta);
    const group = _getActiveIndicatorGroupMeta(meta);
    const groupEl = document.getElementById('v5-head-group');
    if (groupEl) {
        const g = group?.label || '';
        const same = _normalizeLabelForCompare(g).replace(/s$/, '') === _normalizeLabelForCompare(ind?.label).replace(/s$/, '');
        groupEl.textContent = g && !same ? g : t('América Latina');
        // Marca del grupo (comercio directo / bilateral) tambien en la cabecera
        const tone = GROUP_STYLE[group?.id]?.tone || '';
        groupEl.className = tone ? `v5-head__grp v5-head__grp--${tone}` : '';
    }
    const metaEl = document.getElementById('v5-head-meta');
    if (!metaEl || !cat || !ind) return;
    const levels = { country: t('por país'), region: t('por región'), subnational: t('por provincia o estado') };
    const sp = _indicatorYearSpan(cat.id, ind);
    const parts = [
        _indicatorUnitLabel(cat, ind),
        State.get('activeIndicator')?.startsWith('bilateral_') ? t('por socio comercial')
            : (cat.id === 'trade' ? t('{lvl} (lo que vende y compra)', { lvl: levels[State.get('geoLevel')] }) : levels[State.get('geoLevel')]),
        sp ? `${sp[0]}–${sp[1]}` : '',
    ].filter(Boolean);
    metaEl.textContent = parts.join(' · ');
    // Avisos de la base para este tema (p. ej. comercio directo aun en la 1.9.0): se dicen, no se esconden
    const aviso = document.getElementById('v5-head-aviso');
    if (aviso) {
        // El aviso de una tabla solo sale con sus indicadores: el del comercio directo (aun la 1.9.0) no va en el
        // bilateral, que es otra tabla.
        const prods = meta?.fuente?.productos || [];
        const notaDe = id => prods.find(pr => pr.id === id)?.nota || '';
        const ajena = cat.id === 'trade'
            ? notaDe(ind.id?.startsWith('bilateral_') ? 'trade_direct_long' : 'trade_bilateral_long')
            : '';
        // en inglés, la base trae sus avisos en inglés (avisos_en) y se usan en lugar de los españoles
        const avisosCat = EN && Array.isArray(cat.avisos_en) && cat.avisos_en.length ? cat.avisos_en : (cat.avisos || []);
        const notaInd = EN && ind.nota_en ? ind.nota_en : ind.nota;
        const avs = [...avisosCat.filter(a => !ajena || a !== ajena), notaInd].filter(Boolean);
        aviso.hidden = !avs.length;
        aviso.textContent = avs.join(' ');
        aviso.title = avs.length ? aviso.textContent : '';   // el aviso se recorta en pantallas estrechas: entero al pasar el puntero
    }
    const headTxt = document.querySelector('.v5-head__txt');
    if (headTxt && headTxt.dataset.key !== `${cat.id}|${ind.id}`) {
        headTxt.dataset.key = `${cat.id}|${ind.id}`;
        headTxt.classList.remove('v5-swap'); void headTxt.offsetWidth; headTxt.classList.add('v5-swap');
    }
}

function _setSubPanelOpen(open) {
    const sub = document.getElementById('v5-sub');
    if (!sub) return;
    sub.classList.toggle('is-folded', !open);
    document.body.classList.toggle('v5-sub-folded', !open);
    document.getElementById('v5-sub-fold')?.setAttribute('aria-expanded', String(open));
    const unfold = document.getElementById('v5-sub-unfold');
    if (unfold) unfold.hidden = open && !_isNarrowViewport();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 340);
}

/* Titulo, ambito, ano y fuente dentro del lienzo del mapa. Sin esto una captura
   del mapa no se entiende sola (INFORME.md 4.1, punto 7). */
function _updateMapCaption(meta) {
    const titleEl = document.getElementById('map-caption-title');
    const subEl = document.getElementById('map-caption-sub');
    const srcEl = document.getElementById('map-canvas-source');
    if (!titleEl || !subEl) return;
    const cat = (meta || DataLoader.getMetadata()).categories
        .find(c => c.id === State.get('activeCategory'));
    const ind = document.getElementById('indicator-label')?.textContent || '';
    titleEl.textContent = [cat?.label, ind].filter(Boolean).join(' · ');
    const levelLabel = { country: t('Países'), region: t('Regiones'),
                         subnational: t('Subnacional') }[State.get('geoLevel')]
                       || State.get('geoLevel');
    subEl.textContent = t('América Latina') + ' · ' + levelLabel + ' · ' + State.get('currentYear');
    if (srcEl) srcEl.textContent = document.getElementById('footer-source')?.textContent || '';
}

function _updateFooterSource(catId) {
    const footerSource = document.getElementById('footer-source');
    if (!footerSource) return;
    const source = FOOTER_SOURCE_LABELS[catId] || t('Fuente: ver fuentes y método');
    const citation = DATASET_CITATIONS[catId] || DATASET_CITATIONS.default;
    const f = DataLoader.getMetadata()?.fuente;
    const base = f?.version ? t('Datos: base agraria de América Latina v{v}', { v: f.version }) : '';
    footerSource.textContent = [base, source, `${t('Cita:')} ${citation}`].filter(Boolean).join(' · ');
    footerSource.title = f?.contrato_sha256 ? t('Leída por contrato con huella {h}…, construida el {d}', { h: f.contrato_sha256.slice(0, 12), d: f.construido || '' }) : '';
}

function _bindIndicatorInfoButton() {
    const btn = document.getElementById('btn-indicator-info');
    if (!btn) return;
    let mobileInfoTimer = null;
    btn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (mobileInfoTimer) {
            clearTimeout(mobileInfoTimer);
            mobileInfoTimer = null;
        }
        if (window.matchMedia?.('(max-width: 760px)').matches) {
            btn.classList.toggle('open');
            if (btn.classList.contains('open')) {
                mobileInfoTimer = setTimeout(() => {
                    btn.classList.remove('open');
                    btn.blur();
                    mobileInfoTimer = null;
                }, 4500);
            } else {
                btn.blur();
            }
            return;
        }
        btn.classList.toggle('open');
        if (!btn.classList.contains('open')) btn.blur();
    });
    document.addEventListener('click', event => {
        if (mobileInfoTimer) {
            clearTimeout(mobileInfoTimer);
            mobileInfoTimer = null;
        }
        if (!btn.contains(event.target)) btn.classList.remove('open');
    });
}

function _buildIndicatorInfoTooltip(meta) {
    const cat = meta?.categories?.find(c => c.id === State.get('activeCategory'));
    const ind = _getActiveIndicator(meta);
    if (!cat || !ind) {
        return {
            title: t('Indicador'),
            value: t('Sin indicador activo'),
            sub: t('Selecciona una categoría e indicador para ver su definición.'),
        };
    }

    const group = _getActiveIndicatorGroupMeta(meta);
    const sourceInfo = CATEGORY_SOURCE_INFO[cat.id] || {};
    const unit = _indicatorUnitLabel(cat, ind);
    const field = State.get('activeUnit') === 'GJ' && ind.dataFieldGJ ? ind.dataFieldGJ : ind.dataField;
    const view = _viewLabel(State.get('activeView'));
    const description = INDICATOR_HELP[ind.id] || t('Muestra {i} dentro de {c}.', { i: ind.label, c: cat.label });
    const note = _indicatorInfoNote(cat, group, ind);
    const groupLabel = group?.label ? `${cat.label} / ${group.label}` : cat.label;
    const sub = [
        _html(description),
        '',
        `<strong>${t('Unidad:')}</strong> ${_html(unit || t('según indicador'))} | <strong>${t('Vista:')}</strong> ${_html(view)}`,
        note ? `<strong>${t('Nota:')}</strong> ${_html(note)}` : '',
    ].filter(line => line !== '').join('<br>');

    return {
        title: groupLabel,
        value: _html(ind.label),
        sub,
    };
}

function _indicatorInfoSummary(meta) {
    const cat = meta?.categories?.find(c => c.id === State.get('activeCategory'));
    const ind = _getActiveIndicator(meta);
    const group = _getActiveIndicatorGroupMeta(meta);
    if (!cat || !ind) return t('Selecciona un indicador para ver que muestra.');

    const description = INDICATOR_HELP[ind.id] || t('Muestra {i} dentro de {c}.', { i: ind.label, c: cat.label });
    const note = _indicatorInfoNote(cat, group, ind);
    return [description, note].filter(Boolean).join(' ');
}

function _plainText(value) {
    return String(value ?? '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
}

function _titleCase(value) {
    const text = String(value ?? '');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function _indicatorUnitLabel(cat, ind) {
    // Capataz de LATAM (1-dic-2026): el directo va en equivalente primario (la cana, en cana) y el bilateral en
    // partida comerciada; por eso no suman igual. El visor lo dice en la unidad.
    // Con `bases` en los datos, el directo dice la base activa (producto o equivalente primario).
    if (cat?.id === 'trade' && ind?.unit === 'toneladas') {
        if (ind.id?.startsWith('bilateral_')) return t('t de producto comerciado');
        return _tradeBaseLabel(cat) || t('t en equivalente primario');
    }
    if (State.get('activeUnit') === 'GJ' && ind?.dataFieldGJ) {
        return ind.id === 'yield' ? 'GJ/ha' : 'GJ';
    }
    return (ind?.unit ? t(ind.unit) : '') || cat?.unitOptions?.find(opt => opt.id === State.get('activeUnit'))?.label || '';
}

function _indicatorInfoNote(cat, group, ind) {
    if (!ind) return '';
    if (ind.id?.startsWith('bilateral_')) {
        return t('La matriz bilateral del visor está disponible en toneladas; no se muestran energía, tierra o trabajo incorporado si esos campos no existen en el JSON bilateral.');
    }
    if (cat?.id === 'socioeconomic' && group?.id === 'land_reform') {
        return t('Los indicadores de reforma agraria identifican alcance, intensidad o evento institucional; no son magnitudes productivas aditivas.');
    }
    if (_isNonAdditiveIndicator(ind)) {
        return t('Indicador no aditivo: las opciones de suma, porcentajes o área apilada deben tratarse con cautela.');
    }
    return '';
}

// Close dropdowns when clicking outside
document.addEventListener('click', () => {
    document.querySelectorAll('.query-dropdown').forEach(d => d.classList.remove('open'));
});



function _switchView(viewId) {
    console.log('[VIEW] Switching to:', viewId);
    hideTooltip();
    document.getElementById('btn-indicator-info')?.classList.remove('open');
    if (viewId === 'trend') _ensureDefaultTrendCountry();
    document.body.classList.toggle('about-active', viewId === 'about');
    document.body.classList.toggle('country-profile-active', viewId === 'country');
    document.body.classList.toggle('wiki-active', viewId === 'wiki');
    if (viewId === 'wiki') { const sel = State.get('selectedCountries') || []; if (sel.length && /^[A-Z]{3}$/.test(sel[0])) setWikiCountry(sel[0]); }
    if (viewId === 'about') {
        // Which panel of About to open. Without this the view always landed on «Equipo»,
        // so the cover had nowhere to send a reader asking for methodology and pointed at
        // the raw docs/metodologia.md instead -- a file the browser downloads or shows as
        // plain text. Accepts #view=about&sec=<id> and falls back to the old behaviour.
        const SEC = ['cobertura', 'equipo', 'metodologia', 'publicaciones'];
        // «metodologia» ya no es una seccion de Info: los enlaces viejos van a la vista Metodologia   // «metodos» fuera: leia data/provenance de la 1.9.0 (revisor, 1-dic-2026)
        const src = (_initialHash || location.hash || '').replace(/^#/, '');
        const m = /(?:^|&)sec=([a-z]+)/.exec(src);
        const sec = m && SEC.includes(m[1]) ? m[1] : 'equipo';
        if (sec === 'metodologia') {
            setTimeout(() => { State.set('activeView', 'wiki'); _updateSidebarActiveState(); }, 0);
        }
        _activateAboutSection(sec === 'metodologia' ? 'equipo' : sec, DataLoader.getMetadata());
    }
    document.querySelectorAll('.viz-panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById(`panel-${viewId}`);
    if (panel) { panel.classList.add('active'); }

    // Show/hide selection bar (bilateral has its own controls)
    const selBar = document.getElementById('selection-bar');
    if (selBar) selBar.style.display = viewId === 'bilateral' ? 'none' : '';

    const selectedItems = _getSelectedItems();
    if (viewId !== 'trend' && selectedItems.length > 1) {
        _setSelectedItems([selectedItems[0]]);
        _updateQueryBarLabels(DataLoader.getMetadata());
    }
    const selectedCountries = State.get('selectedCountries') || [];
    if (viewId === 'bilateral' && selectedCountries.length > 1) {
        State.setCountries([selectedCountries[0]]);
    }

    // Update sidebar active state
    _updateActiveViewButton(viewId);

    // Update view tab highlight
    document.querySelectorAll('.view-tab').forEach(b => {
        b.classList.toggle('active', b.dataset.view === viewId);
    });

    // Split-mode pair: trend panel shown beside map on wide screens
    _applySplitLayout();

    // Rebuild options panel since available options depend on the active view
    _buildRPOptions();
    _buildRPProducts();
    _buildRPPartners();
    _buildRPTerritories();
    _syncRightPanelState();
    if ((viewId === 'bilateral' || _isBilateralIndicator()) && !DataLoader.isBilateralLoaded?.()) {
        DataLoader.loadBilateral?.().then(() => {
            // Productos y socios del bilateral (no los del comercio directo) en Flujos, Lineas, Composicion y Tabla
            if (!_isBilateralIndicator()) return;
            _buildRPProducts();
            _buildRPPartners();
            _updateCurrentView();
        });
    }

    // Update info button
    document.querySelectorAll('.about-toggle-btn').forEach(btn => {
        btn.classList.toggle('active', viewId === 'about');
    });

    _updateCurrentView();
    if (_isSplitActive()) updateTrendView();
}

function _ensureDefaultTrendCountry() {
    if (State.get('geoLevel') !== 'country') return;
    if ((State.get('selectedCountries') || []).length > 0) return;
    const fallback = ['BRA', 'MEX', 'ARG', 'COL'].find(code => DataLoader.getCountryName(code)) || 'BRA';
    State.setCountries([fallback]);
}

function _activateAboutSection(sectionId = 'equipo', meta = DataLoader.getMetadata()) {
    const section = sectionId || 'equipo';
    document.querySelectorAll('.about-nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.section === section);
    });
    document.querySelectorAll('.about-section').forEach(el => {
        el.classList.toggle('active', el.id === `about-${section}`);
    });
    if (section === 'cobertura') _ensureAboutCoverage(meta);
}

/* "Como trabajamos" is loaded the first time its tab is opened: the module plus the
   provenance JSON it reads are ~110 KB, which has no business in the initial payload. */
let _metodosLoading = null;
function _ensureComoTrabajamos() {
    const host = document.getElementById('metodos-host');
    if (!host || _metodosLoading) return;
    _metodosLoading = import('./methods/como-trabajamos.js?v=20260908b')
        .then(mod => mod.default.render(host))
        .catch(err => {
            _metodosLoading = null;
            console.error('[ABOUT] "Como trabajamos" no se pudo cargar:', err);
            host.innerHTML = `<p class="pv-empty">${t('No se pudo cargar la sección.')}</p>`;
        });
}

function _syncRightPanelState() {
    const panel = document.getElementById('right-panel');
    if (!panel) return;
    const products = document.getElementById('rp-products');
    const productsVisible = products && products.style.display !== 'none';
    const partners = document.getElementById('rp-partners');
    const partnersVisible = partners && partners.style.display !== 'none';
    const view = State.get('activeView');
    const visibleSections = [...panel.querySelectorAll('.rp-section')]
        .filter(section => section.style.display !== 'none');
    const openSections = visibleSections
        .filter(section => !section.classList.contains('collapsed'));
    panel.classList.toggle('map-view', view === 'map');
    panel.classList.toggle('has-products', !!productsVisible || !!partnersVisible);
    panel.classList.toggle('all-open', openSections.length >= 3);
    panel.dataset.openSections = String(openSections.length);
}

// Split layout helpers - keep a trend chart visible alongside the map on wide screens
function _isSplitActive() {
    return State.get('splitMode') === true
        && State.get('activeView') === 'map'
        && window.innerWidth >= 960;
}

function _applySplitLayout() {
    const on = State.get('splitMode') === true;
    const active = _isSplitActive();
    document.body.classList.toggle('split-mode', on);
    document.body.classList.toggle('split-active', active);
    const trendPanel = document.getElementById('panel-trend');
    if (trendPanel) trendPanel.classList.toggle('active-pair', active);
}

/* -----------------------------------------------
   Selection bar (country chips)
   ----------------------------------------------- */
var _initDone = false;

function _getSelectedItems() {
    const selectedItems = State.get('selectedItems');
    if (Array.isArray(selectedItems) && selectedItems.length > 0) return selectedItems;
    const cropItem = State.get('cropItem');
    return cropItem && cropItem !== 'all' ? [cropItem] : [];
}

function _isBilateralIndicator() {
    return State.get('activeIndicator')?.startsWith('bilateral_');
}

function _getSelectedPartners() {
    const selectedPartners = State.get('selectedPartners');
    return Array.isArray(selectedPartners) ? selectedPartners : [];
}

function _setSelectedPartners(partners) {
    State.set('selectedPartners', [...new Set((partners || []).filter(Boolean))]);
}

function _toggleSelectedPartner(name) {
    const current = _getSelectedPartners();
    _setSelectedPartners(current.includes(name)
        ? current.filter(partner => partner !== name)
        : [...current, name]);
}

function _clearSelectedPartners() {
    _setSelectedPartners([]);
}

function _setSelectedItems(items) {
    const unique = [...new Set((items || []).filter(Boolean))];
    State.set('selectedItems', unique);
    State.set('cropItem', unique.length === 1 ? unique[0] : 'all');
    State.set('cropCategory', 'all');
}

function _allowsMultiProductSelection() {
    return State.get('activeView') === 'trend';
}

function _toggleSelectedItem(name) {
    const current = _getSelectedItems();
    if (!_allowsMultiProductSelection()) {
        _setSelectedItems(current.includes(name) ? [] : [name]);
        return;
    }
    _setSelectedItems(current.includes(name)
        ? current.filter(item => item !== name)
        : [...current, name]);
}

function _clearSelectedItems() {
    _setSelectedItems([]);
}

function _buildSelectionBar() {
    const bar = document.getElementById('selection-bar');
    bar.innerHTML = '';

    // Country chips
    const selected = State.get('selectedCountries');
    selected.forEach((code, i) => {
        const chip = document.createElement('div');
        const chipType = _territoryChipType(code);
        chip.className = `sel-chip sel-chip-territory sel-chip-${chipType.className}`;
        const color = CAT_COLORS[i % CAT_COLORS.length];
        const countryName = DataLoader.getCountryName(code);
        const countryLabel = shortEntityLabel(countryName);
        if (countryName !== countryLabel) chip.title = countryName;
        chip.innerHTML = `
            <span class="sel-chip-color" style="background:${color}"></span>
            <span class="sel-chip-kind">${chipType.label}</span>
            <span>${countryLabel}</span>
            <span class="sel-chip-remove" data-code="${code}">&times;</span>
        `;
        chip.querySelector('.sel-chip-remove').addEventListener('click', () => {
            State.removeCountry(code);
        });
        bar.appendChild(chip);
    });

    // Item chips (specific items can be multi-selected in trend facets)
    const selectedItems = _getSelectedItems();
    const cropCategory = State.get('cropCategory');
    if (selectedItems.length > 0) {
        selectedItems.forEach(itemLabel => {
            const chip = document.createElement('div');
            chip.className = 'sel-chip sel-chip-product';
            const displayLabel = shortItemLabel(itemLabel);
            if (displayLabel !== itemLabel) chip.title = itemLabel;
            chip.innerHTML = `
                <span class="sel-chip-color" style="background:var(--c-accent)"></span>
                <span class="sel-chip-kind">${_itemChipKindLabel()}</span>
                <span>${displayLabel}</span>
                <span class="sel-chip-remove">&times;</span>
            `;
            chip.querySelector('.sel-chip-remove').addEventListener('click', () => {
                _setSelectedItems(selectedItems.filter(item => item !== itemLabel));
                _buildSelectionBar();
                _updateQueryBarLabels(DataLoader.getMetadata());
                _buildRPOptions();
                _buildRPProducts();
                _updateCurrentView();
            });
            bar.appendChild(chip);
        });
    } else if (cropCategory !== 'all') {
        const chip = document.createElement('div');
        chip.className = 'sel-chip sel-chip-product';
        chip.innerHTML = `
            <span class="sel-chip-color" style="background:var(--c-accent)"></span>
            <span class="sel-chip-kind">${t('Grupo')}</span>
            <span>${cropCategory}</span>
            <span class="sel-chip-remove">&times;</span>
        `;
        chip.querySelector('.sel-chip-remove').addEventListener('click', () => {
            _clearSelectedItems();
            _buildSelectionBar();
            _updateQueryBarLabels(DataLoader.getMetadata());
            _buildRPOptions();
            _buildRPProducts();
            _updateCurrentView();
        });
        bar.appendChild(chip);
    }

    const selectedPartners = _getSelectedPartners();
    if (_isBilateralIndicator() && selectedPartners.length > 0) {
        selectedPartners.forEach(partnerName => {
            const chip = document.createElement('div');
            chip.className = 'sel-chip sel-chip-partner';
            const displayLabel = partnerLabel(partnerName);
            if (displayLabel !== partnerName) chip.title = partnerName;
            chip.innerHTML = `
                <span class="sel-chip-color" style="background:#8B5E3C"></span>
                <span class="sel-chip-kind">${t('Socio')}</span>
                <span>${displayLabel}</span>
                <span class="sel-chip-remove">&times;</span>
            `;
            chip.querySelector('.sel-chip-remove').addEventListener('click', () => {
                _setSelectedPartners(selectedPartners.filter(partner => partner !== partnerName));
                _buildSelectionBar();
                _buildRPPartners();
                _updateCurrentView();
            });
            bar.appendChild(chip);
        });
    }

    // Rebuild view buttons (availability may have changed when selection changes)
    _buildTopViews();

    // Rebuild right panel territories (NOT options - avoid cascade loop)
    _buildRPTerritories();
    _buildRPPartners();

    // Several option groups depend on selection count: trend layout pills and
    // map metrics such as "% de America Latina".
    if (State.get('activeView') === 'trend' || State.get('activeView') === 'map') {
        _buildRPOptions();
    }

    // Only update views after init is complete (avoid premature render with 0-size containers)
    if (_initDone) {
        _updateCurrentView();
    }
}

function _territoryChipType(code) {
    if (code === 'latin_america') return { label: t('LatAm'), className: 'latam' };
    if (REGIONS[code]) return { label: t('Región'), className: 'region' };
    if (State.get('geoLevel') === 'subnational') return { label: t('Subnac.'), className: 'subnational' };
    return { label: t('País'), className: 'country' };
}

/* -----------------------------------------------
   Right Panel
   ----------------------------------------------- */
function _buildRightPanel(meta) {
    // Delegated click handler — survives any re-render of section content
    // and any change of inner DOM. The previous per-header binding worked at
    // init but the user reported the PRODUCTOS / USOS DEL SUELO header
    // refusing to collapse in landuse/bilateral, which only makes sense if
    // the listener was somehow lost or shadowed. Delegation makes that
    // impossible: there's a single handler on the panel, no matter what.
    const panel = document.getElementById('right-panel');
    if (panel && !panel.dataset.collapseBound) {
        panel.dataset.collapseBound = '1';
        panel.addEventListener('click', (e) => {
            const header = e.target.closest('.rp-section-header');
            if (!header || !panel.contains(header)) return;
            const section = header.closest('.rp-section');
            if (!section) return;
            e.stopPropagation();
            section.classList.toggle('collapsed');
            _focusMobileRightPanelSection(section);
            _syncRightPanelState();
            window.dispatchEvent(new Event('resize'));
        });
    }
    document.getElementById('rp-options')?.classList.remove('collapsed');

    _buildRPOptions(meta);
    _buildRPProducts();
    _buildRPPartners();
    _buildRPTerritories();
}

function _initRightPanelResize() {
    const panel = document.getElementById('right-panel');
    const handle = document.getElementById('right-panel-resizer');
    if (!panel || !handle) return;

    const clamp = value => Math.max(300, Math.min(Math.round(window.innerWidth * 0.48), 520, value));
    const saved = Number(localStorage.getItem('latamRightPanelWidth'));
    if (Number.isFinite(saved)) {
        panel.style.setProperty('--right-panel-w', clamp(saved) + 'px');
    }

    let startX = 0;
    let startWidth = 0;
    const onMove = event => {
        const nextWidth = clamp(startWidth + (startX - event.clientX));
        panel.style.setProperty('--right-panel-w', nextWidth + 'px');
        window.dispatchEvent(new Event('resize'));
    };
    const onUp = () => {
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-right-panel');
        localStorage.setItem('latamRightPanelWidth', Math.round(panel.getBoundingClientRect().width));
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    };

    handle.addEventListener('pointerdown', event => {
        if (panel.classList.contains('hidden')) return;
        startX = event.clientX;
        startWidth = panel.getBoundingClientRect().width;
        handle.classList.add('dragging');
        document.body.classList.add('resizing-right-panel');
        handle.setPointerCapture?.(event.pointerId);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp, { once: true });
        event.preventDefault();
    });

    window.addEventListener('resize', () => {
        if (panel.classList.contains('hidden')) return;
        const width = clamp(panel.getBoundingClientRect().width);
        panel.style.setProperty('--right-panel-w', width + 'px');
    });
}

function _setRightPanelOpen(open, { prepareMobile = true, resizeDelay = 250 } = {}) {
    const panel = document.getElementById('right-panel');
    const toggle = document.getElementById('btn-toggle-panel');
    if (!panel) return;

    panel.classList.toggle('hidden', !open);
    document.body.classList.toggle('right-panel-hidden', !open);
    toggle?.classList.toggle('active', open);
    toggle?.setAttribute('aria-label', open ? t('Cerrar opciones') : t('Abrir opciones'));
    toggle?.setAttribute('aria-expanded', String(open));
    if (open && prepareMobile) _prepareMobileRightPanelOpen();
    setTimeout(() => window.dispatchEvent(new Event('resize')), resizeDelay);
}

function _initResponsivePanels() {
    const panel = document.getElementById('right-panel');
    const toggle = document.getElementById('btn-toggle-panel');
    if (!panel || !toggle) return;

    const mq = window.matchMedia('(max-width: 760px)');
    const apply = () => {
        if (mq.matches) {
            _setRightPanelOpen(false, { prepareMobile: false, resizeDelay: 120 });
        } else {
            _setRightPanelOpen(true, { prepareMobile: false, resizeDelay: 120 });
        }
    };

    apply();
    mq.addEventListener?.('change', apply);
}

function _initMobileRightPanelDismiss() {
    const panel = document.getElementById('right-panel');
    if (!panel || panel.dataset.mobileDismissBound) return;
    panel.dataset.mobileDismissBound = '1';

    let startY = 0;
    let lastY = 0;
    let dragging = false;

    const resetDrag = () => {
        dragging = false;
        startY = 0;
        lastY = 0;
        panel.classList.remove('dragging-down');
        panel.style.removeProperty('--panel-drag-y');
    };

    panel.addEventListener('pointerdown', event => {
        if (!_isMobileRightPanel() || panel.classList.contains('hidden')) return;
        // The sheet now has a real close button inside the drag zone. Capturing the pointer
        // there would swallow its click and leave the only visible exit inert.
        if (event.target?.closest?.('#right-panel-close')) return;
        const rect = panel.getBoundingClientRect();
        const localY = event.clientY - rect.top;
        if (localY > 58) return;
        dragging = true;
        startY = event.clientY;
        lastY = event.clientY;
        panel.classList.add('dragging-down');
        panel.setPointerCapture?.(event.pointerId);
    });

    panel.addEventListener('pointermove', event => {
        if (!dragging) return;
        lastY = event.clientY;
        const dy = Math.max(0, event.clientY - startY);
        if (dy > 3) event.preventDefault();
        panel.style.setProperty('--panel-drag-y', `${Math.min(dy, 140)}px`);
    });

    const finishDrag = () => {
        if (!dragging) return;
        const dy = Math.max(0, lastY - startY);
        resetDrag();
        if (dy > 54) _setRightPanelOpen(false);
    };

    panel.addEventListener('pointerup', finishDrag);
    panel.addEventListener('pointercancel', resetDrag);
}

function _isNarrowViewport() {
    return window.matchMedia?.('(max-width: 760px)').matches || window.innerWidth <= 760;
}

function _isMobileRightPanel() {
    return _isNarrowViewport();
}

function _prepareMobileRightPanelOpen() {
    if (!_isMobileRightPanel()) return;
    document.getElementById('rp-options')?.classList.remove('collapsed');
    document.getElementById('rp-territories')?.classList.remove('collapsed');
    document.getElementById('rp-products')?.classList.add('collapsed');
    document.getElementById('rp-partners')?.classList.add('collapsed');
    _syncRightPanelState();
    const viewId = State.get('activeView');
    if (viewId === 'trend') {
        _updateYearRangeFromData();
        updateTimeline();
    }
}

function _focusMobileRightPanelSection(section) {
    if (!_isMobileRightPanel() || !section || section.classList.contains('collapsed')) return;
    const options = document.getElementById('rp-options');
    const products = document.getElementById('rp-products');
    const partners = document.getElementById('rp-partners');
    const territories = document.getElementById('rp-territories');

    if (section.id === 'rp-options') {
        products?.classList.add('collapsed');
        partners?.classList.add('collapsed');
        territories?.classList.remove('collapsed');
    } else {
        options?.classList.add('collapsed');
        [products, partners, territories].forEach(el => {
            if (el && el !== section) el.classList.add('collapsed');
        });
    }
}

function _buildRPOptions(meta) {
    if (!meta) meta = DataLoader.getMetadata();
    const body = document.getElementById('rp-options-body');
    if (!body) return;
    body.innerHTML = '';
    body.scrollTop = 0;

    const view = State.get('activeView');
    const catId = State.get('activeCategory');
    const cat = meta.categories.find(c => c.id === catId);
    const geoLevel = State.get('geoLevel');
    const selected = State.get('selectedCountries');
    const hasItems = ['agriculture', 'trade', 'livestock', 'landuse', 'labor'].includes(catId);
    let activeInd = _getActiveIndicator(meta);
    if (!activeInd && cat?.indicatorGroups?.length) {
        const firstInd = cat.indicatorGroups.flatMap(ig => ig.indicators || []).find(ind => ind.enabled);
        if (firstInd) {
            State.set('activeIndicator', firstInd.id);
            activeInd = firstInd;
            _updateQueryBarLabels(meta);
        }
    }
    const isBilateralIndicator = activeInd?.id?.startsWith('bilateral_');

    // -- Indicator selector --
    const activeUnit = State.get('activeUnit');
    const isEnergy = activeUnit === 'GJ';

    // Auto-switch indicator if current one doesn't support GJ
    if (isEnergy && cat && cat.unitToggle) {
        const activeInd = State.get('activeIndicator');
        let found = false;
        for (const ig of (cat.indicatorGroups || [])) {
            for (const ind of ig.indicators) {
                if (ind.id === activeInd && ind.dataFieldGJ) found = true;
            }
        }
        if (!found) {
            // Switch to first indicator that has GJ
            let switched = false;
            for (const ig of (cat.indicatorGroups || [])) {
                for (const ind of ig.indicators) {
                    if (ind.enabled && ind.dataFieldGJ) {
                        State.set('activeIndicator', ind.id);
                        _updateQueryBarLabels(meta);
                        switched = true;
                        break;
                    }
                }
                if (switched) break;
            }
        }
    }

    // v2: el indicador se elige en la columna de la izquierda (v5-sub); aqui solo opciones de la vista.

    // -- Unit toggle / display - visible for categories with unitToggle (not bilateral view) --
    if (cat && cat.unitToggle && cat.unitOptions && view !== 'bilateral') {
        const curInd = cat.indicatorGroups?.flatMap(ig => ig.indicators).find(i => i.id === State.get('activeIndicator'));
        if (curInd && curInd.dataFieldGJ) {
            // Indicator supports energy toggle - adapt labels to indicator type
            const currentUnit = State.get('activeUnit') || cat.unitOptions[0].id;
            const isYield = curInd.dataField === 'yield';
            const unitOpts = isYield
                ? [{ id: 'toneladas', label: t('t/ha') }, { id: 'GJ', label: t('GJ/ha') }]
                : cat.unitOptions;
            const group = _createRPGroup(t('Unidad de medida'));
            group.classList.add('rp-group-wide', 'rp-measure-group');
            const pills = _createRPPills(unitOpts, currentUnit, val => {
                State.set('activeUnit', val);
                _updateQueryBarLabels(meta);
                _buildRPOptions(meta);
                _updateAllViews();
            });
            group.appendChild(pills);
            body.appendChild(group);
        } else {
            // Indicator doesn't support GJ - no toggle needed, just reset unit
            if (State.get('activeUnit') === 'GJ') {
                State.set('activeUnit', cat.unitOptions[0].id);
            }
        }
    }

    // -- Scale pills (Linear | Log) - only for map and trend --
    // Areas apiladas: la escala logaritmica deforma el apilado (y en el bilateral el area va al 100 %), asi que
    // con «Area» el conmutador no se pinta (regla de botones).
    const bilateralStackOk = isBilateralIndicator && _getSelectedItems().length <= 1;
    const stackedOn = view === 'trend' && State.get('chartType') === 'stacked'
        && (isBilateralIndicator ? bilateralStackOk : true);
    const canUseLogScale = (view === 'map' || view === 'trend') && !stackedOn && _canUseLogScale(meta);
    if (canUseLogScale) {
        const group = _createRPGroup(view === 'trend' ? t('Escala del eje') : t('Escala de color'));
        group.classList.add('rp-group-wide', 'rp-scale-group');
        const pills = _createRPPills([
            { id: 'linear', label: t('Lineal') },
            { id: 'log', label: t('Logarítmica') }
        ], State.get('scaleType'), val => {
            State.set('scaleType', val);
            _updateCurrentView();
        });
        group.appendChild(pills);
        body.appendChild(group);
    } else if (State.get('scaleType') === 'log') {
        State.set('scaleType', 'linear');
    }

    // -- Representación del mapa (Juan, 3-dic-2026: «por defecto burbujas, segundo otra cosa chula y moderna, no picos, y
    //    luego coropletas»): burbujas, cartograma o coropletas. Solo con cifras que se suman y en país o región; si no,
    //    el conmutador no se pinta y el mapa vuelve a coropletas (regla de botones) --
    if (view === 'map' && (geoLevel === 'country' || geoLevel === 'region') && !isBilateralIndicator && mapSymbolsOk()) {
        const group = _createRPGroup(t('Representación'));
        group.classList.add('rp-group-wide');
        group.appendChild(_createRPPills([
            { id: 'bubbles', label: t('Burbujas'), title: t('Un círculo por país; su área, la cifra') },
            { id: 'dorling', label: t('Cartograma'), title: t('Un círculo por país, cerca de su sitio y sin pisarse; su área, la cifra') },
            { id: 'choropleth', label: t('Coropletas'), title: t('Cada país, del color de su cifra') },
        ], mapModeActivo(), val => {
            State.set('mapMode', val);
            _updateCurrentView();
        }));
        body.appendChild(group);
    }

    // -- Calidad del dato (como Andalucia): solo en el mapa por pais y si la base publica la marca de estimado --
    const hasQuality = view === 'map' && (geoLevel === 'country' || geoLevel === 'subnational') && !isBilateralIndicator
        && typeof DataLoader.hasEstimateField === 'function' && DataLoader.hasEstimateField(_getCurrentDataField());
    if (hasQuality) {
        const group = _createRPGroup(t('Calidad del dato'));
        group.classList.add('rp-group-wide');
        group.appendChild(_createRPPills([
            { id: 'off', label: t('Sin marcar') },
            { id: 'on', label: t('Señalar estimadas'), title: t('Trama densa: cifra estimada. Trama clara: en parte estimada. Sin trama: cifra de fuente.') },
        ], State.get('showQuality') ? 'on' : 'off', val => {
            State.set('showQuality', val === 'on');
            _updateCurrentView();
        }));
        const nota = document.createElement('p');
        nota.className = 'rp-nota';
        nota.innerHTML = `<span><i class="q-mues q-mues--est"></i>${t('estimada')}</span><span><i class="q-mues q-mues--par"></i>${t('en parte')}</span><span><i class="q-mues"></i>${t('de fuente')}</span><small>${t('El puntero lo dice siempre.')}</small>`;
        group.appendChild(nota);
        body.appendChild(group);
    } else if (State.get('showQuality') && view === 'map') {
        State.set('showQuality', false);
    }

    // -- Chart type pills (Líneas | Área apilada) - only for trend view --
    // Stacked area only makes sense with multiple series, so hide the toggle
    // when the user has 0/1 country selected and there's no multi-region default.
    const selectedItemCount = _getSelectedItems().length;
    const trendHasSubnationalSeries = geoLevel === 'subnational' && selected.length > 0;
    const trendHasMultipleSeries = selected.length >= 2
        || selectedItemCount >= 2
        || geoLevel === 'region'
        || catId === 'landuse'
        || trendHasSubnationalSeries;
    if (view === 'trend' && !isBilateralIndicator && trendHasMultipleSeries && _canUseStackedTrend(activeInd)) {
        const group = _createRPGroup(t('Tipo de gráfico'));
        const currentType = State.get('chartType') || 'lines';
        const pills = _createRPPills([
            { id: 'lines', label: t('Líneas'), icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><polyline points="2 13 6 9 9 11 13 5 18 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
            { id: 'stacked', label: t('Área'), icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 13 6 9 9 11 13 5 18 6v8H2z" fill="currentColor" opacity=".78"/></svg>' }
        ], currentType, val => {
            State.set('chartType', val);
            _buildRPOptions(meta);   // con «Área» no hay escala logarítmica
            _updateCurrentView();
        });
        group.appendChild(pills);
        body.appendChild(group);
    } else if (view === 'trend' && isBilateralIndicator && bilateralStackOk) {
        // Bilateral: «Área» = reparto del total del año entre socios (100 %). Con varios productos no hay un
        // total comun que repartir, y el boton no se pinta.
        const group = _createRPGroup(t('Tipo de gráfico'));
        const currentType = State.get('chartType') === 'stacked' ? 'stacked' : 'lines';
        group.appendChild(_createRPPills([
            { id: 'lines', label: t('Líneas'), icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><polyline points="2 13 6 9 9 11 13 5 18 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
            { id: 'stacked', label: t('Área 100 %'), title: t('Reparto del total del año entre socios (socio / total, cálculo del visor)'), icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 3h16v11H2z" fill="currentColor" opacity=".28"/><path d="M2 9 6 7 9 8 13 5 18 6v8H2z" fill="currentColor" opacity=".85"/></svg>' }
        ], currentType, val => {
            State.set('chartType', val);
            _buildRPOptions(meta);
            _updateCurrentView();
        }));
        body.appendChild(group);
    } else if (view === 'trend' && State.get('chartType') === 'stacked') {
        // Reset back to lines when stacked is no longer offered
        State.set('chartType', 'lines');
    }

    // -- Layout pills (Superpuesto | Facetas) - only for trend view --
    if (view === 'trend' && !isBilateralIndicator) {
        const currentLayout = State.get('chartLayout') || 'overlay';
        const layoutOpts = [{ id: 'overlay', label: t('Junto'), title: t('Todas las series en un solo panel') }];
        if (selected.length > 1) {
            layoutOpts.push({ id: 'facet-country', label: t('Territorios'), title: t('Un panel por territorio') });
        }
        if (hasItems) {
            const facetLabel = ITEM_FACET_LABEL[catId] || 'producto';
            layoutOpts.push({ id: 'facet-product', label: _titleCase(t(facetLabel)), title: t('Un panel por {f}', { f: t(facetLabel) }) });
        }
        const validIds = layoutOpts.map(o => o.id);
        if (!validIds.includes(currentLayout)) State.set('chartLayout', 'overlay');

        if (layoutOpts.length > 1) {
            const group = _createRPGroup(t('Diseño'));
            const pills = _createRPPills(layoutOpts, validIds.includes(currentLayout) ? currentLayout : 'overlay', val => {
                State.set('chartLayout', val);
                _buildRPOptions(meta);
                _updateCurrentView();
            });
            group.appendChild(pills);
            body.appendChild(group);
        }

        const effectiveLayout = validIds.includes(currentLayout) ? currentLayout : 'overlay';
        if (effectiveLayout !== 'overlay') {
            const yGroup = _createRPGroup(t('Eje Y'));
            const currentYMode = State.get('facetYMode') || 'shared';
            yGroup.appendChild(_createRPPills([
                { id: 'shared', label: t('Compartido') },
                { id: 'free', label: t('Libre por panel') },
            ], currentYMode, val => {
                State.set('facetYMode', val);
                _updateCurrentView();
            }));
            body.appendChild(yGroup);
        } else if ((State.get('facetYMode') || 'shared') !== 'shared') {
            State.set('facetYMode', 'shared');
        }
    } else if (view === 'trend' && isBilateralIndicator) {
        if (State.get('chartType') === 'stacked' && !bilateralStackOk) State.set('chartType', 'lines');
        if ((State.get('chartLayout') || 'overlay') !== 'overlay') State.set('chartLayout', 'overlay');
        if ((State.get('facetYMode') || 'shared') !== 'shared') State.set('facetYMode', 'shared');
    }

    const showTrendAnalysis = (view === 'trend' || (view === 'map' && State.get('splitMode')))
        && !isBilateralIndicator
        && (State.get('chartType') || 'lines') !== 'stacked';
    if (showTrendAnalysis) {
        const group = _createRPGroup(t('Análisis'));
        group.classList.add('rp-group-wide', 'rp-analysis-group');

        group.appendChild(_createRPOptionRow(t('Media móvil'), _createRPPills([
            { id: 'none', label: t('No'), shortLabel: '-' },
            { id: '5', label: t('5 años'), shortLabel: '5' },
            { id: '10', label: t('10 años'), shortLabel: '10' },
            { id: '20', label: t('20 años'), shortLabel: '20' },
        ], State.get('trendMA') || 'none', val => {
            State.set('trendMA', val);
            _updateCurrentView();
        }, 'rp-pills-compact')));

        group.appendChild(_createRPOptionRow(t('Tendencia'), _createRPPills([
            { id: 'off', label: t('No') },
            { id: 'on', label: t('Sí'), shortLabel: '↗', title: t('Mostrar línea de tendencia') },
        ], State.get('trendShowLine') ? 'on' : 'off', val => {
            State.set('trendShowLine', val === 'on');
            _updateCurrentView();
        }, 'rp-pills-compact rp-pills-binary')));

        group.appendChild(_createRPOptionRow(t('Break'), _createRPPills([
            { id: 'off', label: t('No') },
            { id: 'on', label: t('Sí'), shortLabel: 'ϟ', title: t('Mostrar breaks estructurales') },
        ], State.get('trendShowBreaks') ? 'on' : 'off', val => {
            State.set('trendShowBreaks', val === 'on');
            _updateCurrentView();
        }, 'rp-pills-compact rp-pills-binary')));

        body.appendChild(group);
    }

    // -- Map comparison (1 Mapa | 2 Mapas) - only for map view --
    if (view === 'map') {
        const group = _createRPGroup(t('Vista'));
        group.classList.add('rp-group-wide');
        const canSplit = window.innerWidth >= 960;
        const activeLayout = State.get('splitMode') && canSplit
            ? 'split'
            : (State.get('compareMode') ? 'dual' : 'single');
        const pills = _createRPPills([
            { id: 'single', label: t('1 mapa'), shortLabel: '1', icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="3" y="3" width="14" height="10" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' },
            { id: 'dual', label: t('2 mapas'), shortLabel: '2', icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="2" y="3" width="7" height="10" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="11" y="3" width="7" height="10" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>' },
            { id: 'split', label: t('Mapa + serie'), shortLabel: t('Serie'), disabled: !canSplit, title: canSplit ? t('Mapa + serie') : t('Disponible desde pantalla mediana'), icon: '<svg viewBox="0 0 20 16" aria-hidden="true"><rect x="2" y="3" width="7" height="10" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M11 12l2-3 2 1 3-5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>' }
        ], activeLayout, val => {
            if (val === 'single') {
                State.set('compareMode', false);
                State.set('splitMode', false);
            } else if (val === 'dual') {
                State.set('splitMode', false);
                State.set('compareMode', true);
                if (State.get('startYear') === State.get('currentYear')) {
                    const range = State.get('yearRange');
                    State.set('startYear', range[0]);
                }
            } else if (val === 'split') {
                State.set('compareMode', false);
                State.set('splitMode', true);
            }
            _updateCurrentView();
        }, 'rp-pills-compact');
        group.appendChild(pills);
        body.appendChild(group);
    }

    // -- Axis mode - only for views that support it (not treemap, not bilateral) --
    // pct_territory only makes sense when category has items AND a specific item is selected
    // index only makes sense for trend (time series)
    const showMetric = view !== 'treemap' && view !== 'bilateral' && !isBilateralIndicator;
    if (showMetric) {
        // Ranking por producto: cada barra es un producto, asi que «% del territorio» (producto / total del
        // territorio) y «% de AL» (producto aqui / ese producto en AL) tienen sentido sin elegir producto.
        const rankingByProduct = view === 'ranking' && hasItems && (State.get('rankingMode') || 'byCountry') === 'byProduct';
        const hasSpecificItem = hasItems && (_getSelectedItems().length > 0 || rankingByProduct);

        let metricOpts = [{ id: 'absolute', label: t('Valor absoluto'), shortLabel: t('Absoluto') }];
        const supportsRelativeMetrics = _canUseRelativeMetric(activeInd);
        const supportsIndexMetric = _canUseIndexMetric(activeInd);
        if (hasSpecificItem && supportsRelativeMetrics) {
            metricOpts.push({ id: 'pct_territory', label: t('% del territorio'), shortLabel: t('% terr.'), title: t('Cálculo del visor: producto / total del territorio, mismo año') });
        }
        if (supportsRelativeMetrics) {
            metricOpts.push({ id: 'pct_total', label: t('% de la región'), shortLabel: t('% AL') });
        }
        if (view === 'trend' && supportsIndexMetric && geoLevel !== 'subnational') {
            metricOpts.push({ id: 'index', label: t('Índice 100') });
        }
        const isBalanceIndicator = _isBalanceIndicator(activeInd);
        const isLatamAggregate = geoLevel === 'country' && selected.length === 0;
        const isSubnationalAggregate = geoLevel === 'subnational' && selected.length === 0;
        const pctTotalLabel = geoLevel === 'subnational'
            ? t('% del país')
            : (hasSpecificItem ? t('% del producto en AL') : t('% de América Latina'));
        const pctTotalShortLabel = geoLevel === 'subnational'
            ? t('% país')
            : (hasSpecificItem ? t('% prod.') : t('% AL'));
        metricOpts = metricOpts
            .filter(opt => !(isBalanceIndicator && (opt.id === 'pct_territory' || opt.id === 'pct_total' || opt.id === 'index')))
            .filter(opt => !((isLatamAggregate || isSubnationalAggregate) && opt.id === 'pct_total'))
            .map(opt => opt.id === 'pct_total' ? { ...opt, label: pctTotalLabel, shortLabel: pctTotalShortLabel } : opt);

        const validModes = metricOpts.map(o => o.id);
        if (!validModes.includes(State.get('axisMode'))) {
            State.set('axisMode', 'absolute');
        }
        if (metricOpts.length > 1) {
        const group = _createRPGroup(t('Métrica'));
        group.classList.add('rp-group-wide', 'rp-metric-group');
        const pills = _createRPPills(metricOpts, State.get('axisMode'), val => {
            State.set('axisMode', val);
            _buildRPOptions(meta);
            _updateCurrentView();
        }, 'rp-pills-compact');
        group.appendChild(pills);
        body.appendChild(group);
        }
    } else if (view === 'trend' && isBilateralIndicator && State.get('chartType') !== 'stacked') {
        // Bilateral en lineas: toneladas o parte de cada socio en el total del año (socio / total, cálculo del visor).
        // Con «Área 100 %» el reparto ya es la métrica y estas pastillas no cambiarían nada: no se pintan.
        const cur = State.get('axisMode') === 'pct_total' ? 'pct_total' : 'absolute';
        if (State.get('axisMode') !== cur) State.set('axisMode', cur);
        const group = _createRPGroup(t('Métrica'));
        group.classList.add('rp-group-wide', 'rp-metric-group');
        group.appendChild(_createRPPills([
            { id: 'absolute', label: t('Toneladas') },
            { id: 'pct_total', label: t('% del total'), title: t('Parte de cada socio en el total del año: socio / total (cálculo del visor)') },
        ], cur, val => {
            State.set('axisMode', val);
            _buildRPOptions(meta);   // con % no hay escala logarítmica
            _updateCurrentView();
        }, 'rp-pills-compact'));
        body.appendChild(group);
    } else {
        // Treemap and bilateral always use absolute values
        if (State.get('axisMode') !== 'absolute') {
            State.set('axisMode', 'absolute');
        }
    }

    // -- Top N (for ranking / treemap) --
    if (view === 'ranking' || view === 'treemap') {
        const group = _createRPGroup(t('Elementos'));
        const cur = String(State.get('rankingTopN') || 10);
        // Top 50 was rarely useful and crowded the chart - keep just 10 / 20.
        const validCur = ['10', '20'].includes(cur) ? cur : '10';
        if (cur !== validCur) State.set('rankingTopN', Number(validCur));
        const pills = _createRPPills([
            { id: '10', label: t('Top 10') },
            { id: '20', label: t('Top 20') }
        ], validCur, val => {
            State.set('rankingTopN', Number(val));
            _updateCurrentView();
        });
        group.appendChild(pills);
        body.appendChild(group);
    }

    // -- Ranking mode: by country vs by product --
    if (view === 'ranking' && hasItems) {
        const group = _createRPGroup(t('Modo de ranking'));
        const pills = _createRPPills([
            { id: 'byCountry', label: t('Por país') },
            { id: 'byProduct', label: t('Por producto') }
        ], State.get('rankingMode') || 'byCountry', val => {
            State.set('rankingMode', val);
            _buildRPOptions(meta);   // la metrica disponible cambia con el modo (% del territorio por producto)
            _updateCurrentView();
        });
        group.appendChild(pills);
        body.appendChild(group);
    }
    _syncRightPanelState();
}

function _buildRPProducts() {
    const section = document.getElementById('rp-products');
    const headerEl = document.getElementById('rp-products-header');
    const listEl = document.getElementById('rp-product-list');
    const searchEl = document.getElementById('rp-product-search');
    if (!section || !listEl) return;

    const catId = State.get('activeCategory');
    const labels = ITEM_PICKER_LABELS[catId];
    // Show/hide section based on category
    const show = !!labels;
    section.style.display = show ? '' : 'none';
    if (!show) {
        _syncRightPanelState();
        return;
    }

    // Update header text
    if (headerEl) headerEl.textContent = labels.header;
    if (searchEl) searchEl.placeholder = labels.search;
    if (searchEl?.parentElement) searchEl.parentElement.style.display = '';

    listEl.innerHTML = '';
    listEl.className = 'rp-list';

    let selectedItems = _getSelectedItems();
    let selectedItemSet = new Set(selectedItems);
    let currentItem = selectedItems.length === 1 ? selectedItems[0] : 'all';
    let currentCat = State.get('cropCategory');
    const year = State.get('currentYear');
    const geoLevel = State.get('geoLevel');

    // "All" option
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    const isAll = selectedItems.length === 0 && currentCat === 'all';
    allBtn.className = 'picker-item' + (isAll ? ' selected' : '');
    allBtn.innerHTML = `<span class="picker-check">${isAll ? '&#10003;' : ''}</span><span>${labels.all}</span>`;
    allBtn.addEventListener('click', () => {
        _clearSelectedItems();
        _buildSelectionBar();
        _updateQueryBarLabels(DataLoader.getMetadata());
        _buildRPOptions();
        _updateCurrentView();
        _buildRPProducts();
    });
    listEl.appendChild(allBtn);

    // Top items FIRST (most useful - individual crops/products)
    const code = State.get('selectedCountries').length > 0
        ? State.get('selectedCountries')[0]
        : 'latin_america';
    const effectiveGeo = code === 'latin_america' ? 'region' : geoLevel === 'region' ? 'region' : 'country';
    const dataField = _getCurrentDataField();
    const pickerData = _getProductPickerData(code, year, dataField, effectiveGeo);
    const items = pickerData.items;
    const itemNames = pickerData.itemNames;
    const valueByName = new Map(items.map(item => [item.name, item.value]));
    const searchableItems = [];
    const seenSearchItems = new Set();
    const addSearchItem = (name, value = null, itemCode = name) => {
        if (!name || seenSearchItems.has(name)) return;
        seenSearchItems.add(name);
        searchableItems.push({ code: itemCode || name, name, value });
    };
    items.forEach(item => addSearchItem(item.name, item.value, item.code));
    itemNames.forEach(name => addSearchItem(name, valueByName.get(name), name));

    if (pickerData.isBilateral && selectedItems.some(item => !seenSearchItems.has(item))) {
        _clearSelectedItems();
        selectedItems = [];
        selectedItemSet = new Set();
        currentItem = 'all';
        currentCat = 'all';
        _buildSelectionBar();
        _updateQueryBarLabels(DataLoader.getMetadata());
        allBtn.className = 'picker-item selected';
        allBtn.innerHTML = `<span class="picker-check">&#10003;</span><span>${labels.all}</span>`;
    }

    const visibleTopNames = new Set(items.slice(0, 20).map(item => item.name));
    const hiddenSelectedItems = selectedItems.filter(item => !visibleTopNames.has(item));
    if (hiddenSelectedItems.length > 0) {
        const selectedTitle = document.createElement('div');
        selectedTitle.className = 'picker-region-title';
        selectedTitle.textContent = t('Seleccionado');
        listEl.appendChild(selectedTitle);

        hiddenSelectedItems.forEach(itemName => {
            const selectedValue = valueByName.get(itemName);
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'picker-item selected';
            const displayName = shortItemLabel(itemName);
            item.title = displayName !== itemName ? `${displayName} · ${itemName}` : displayName;
            item.innerHTML = `
                <span class="picker-check">&#10003;</span>
                <span>${htmlPicto(itemName, { tam: 18, clase: 'lista' })}${displayName}</span>
                ${Number.isFinite(selectedValue) ? `<span style="color:var(--c-text-3);font-size:10px;margin-left:auto">${fmt(selectedValue)}</span>` : ''}
            `;
            item.addEventListener('click', () => {
                _toggleSelectedItem(itemName);
                _buildSelectionBar();
                _updateQueryBarLabels(DataLoader.getMetadata());
                _buildRPOptions();
                _updateCurrentView();
                _buildRPProducts();
            });
            listEl.appendChild(item);
        });
    }

    // In LABOR the topItems list (Olivar, Uva, etc.) and the Categorías list
    // collapsed to the same thing — the source already gives us aggregated
    // categories. Showing both was confusing, so we hide the topItems block
    // and keep only the aggregated category list below.
    if (items.length > 0 && catId !== 'labor') {
        const itemTitle = document.createElement('div');
        itemTitle.className = 'picker-region-title';
        itemTitle.textContent = _topItemsHeader(catId);
        listEl.appendChild(itemTitle);

        items.slice(0, 20).forEach(topItem => {
            const item = document.createElement('button');
            item.type = 'button';
            const isActive = selectedItemSet.has(topItem.name);
            item.className = 'picker-item' + (isActive ? ' selected' : '');
            const displayName = shortItemLabel(topItem.name);
            item.title = displayName !== topItem.name ? `${displayName} · ${topItem.name}` : displayName;
            item.innerHTML = `
                <span class="picker-check">${isActive ? '&#10003;' : ''}</span>
                <span>${htmlPicto(topItem.name, { tam: 18, clase: 'lista' })}${displayName}</span>
                <span style="color:var(--c-text-3);font-size:10px;margin-left:auto">${fmt(topItem.value)}</span>
            `;
            item.addEventListener('click', () => {
                _toggleSelectedItem(topItem.name);
                _buildSelectionBar();
                _updateQueryBarLabels(DataLoader.getMetadata());
                _buildRPOptions();
                _updateCurrentView();
                _buildRPProducts();
            });
            listEl.appendChild(item);
        });
    }

    // Categories SECOND (aggregate groups)
    const categories = DataLoader.getCategories ? DataLoader.getCategories() : [];
    if (categories.length > 0) {
        const catTitle = document.createElement('div');
        catTitle.className = 'picker-region-title';
        catTitle.style.marginTop = '8px';
        catTitle.textContent = t('Categorías');
        listEl.appendChild(catTitle);

        // In LABOR the Categorías are the breakdown — there's no separate
        // "tipos" list. We treat the picks like topItems: multi-select toggle
        // so the user can stack several categories in trend view (Olivar +
        // Uva + Cereales as overlaid or stacked areas).
        const laborMultiSelect = catId === 'labor';
        categories.forEach(cat => {
            const item = document.createElement('button');
            item.type = 'button';
            const isActive = laborMultiSelect
                ? selectedItemSet.has(cat)
                : (currentCat === cat && currentItem === 'all');
            item.className = 'picker-item' + (isActive ? ' selected' : '');
            item.innerHTML = `<span class="picker-check">${isActive ? '&#10003;' : ''}</span><span>${htmlPicto(cat, { tam: 18, clase: 'lista' })}${t(cat)}</span>`;
            item.addEventListener('click', () => {
                if (laborMultiSelect) {
                    _toggleSelectedItem(cat);
                } else {
                    State.set('selectedItems', []);
                    State.set('cropCategory', cat);
                    State.set('cropItem', 'all');
                }
                _buildSelectionBar();
                _updateQueryBarLabels(DataLoader.getMetadata());
                _buildRPOptions();
                _updateCurrentView();
                _buildRPProducts();
            });
            listEl.appendChild(item);
        });
    }

    // Search filter - replace handler to avoid duplicates
    if (searchEl) {
        const newSearch = searchEl.cloneNode(true);
        newSearch.value = '';
        searchEl.parentNode.replaceChild(newSearch, searchEl);
        newSearch.addEventListener('input', () => {
            const q = newSearch.value.trim().toLowerCase();
            if (!q) {
                _buildRPProducts();
                return;
            }

            const matches = searchableItems
                .filter(item => item.name.toLowerCase().includes(q) || shortItemLabel(item.name).toLowerCase().includes(q))
                .sort((a, b) => {
                    const av = Number.isFinite(a.value) ? a.value : -Infinity;
                    const bv = Number.isFinite(b.value) ? b.value : -Infinity;
                    if (bv !== av) return bv - av;
                    return a.name.localeCompare(b.name);
                })
                .slice(0, 80);

            listEl.innerHTML = '';
            listEl.appendChild(allBtn);

            if (matches.length > 0) {
                const itemTitle = document.createElement('div');
                itemTitle.className = 'picker-region-title';
                itemTitle.textContent = t('Resultados');
                listEl.appendChild(itemTitle);
            }

            matches.forEach(topItem => {
                const item = document.createElement('button');
                item.type = 'button';
                const isActive = selectedItemSet.has(topItem.name);
                item.className = 'picker-item' + (isActive ? ' selected' : '');
                const displayName = shortItemLabel(topItem.name);
                item.title = displayName !== topItem.name ? `${displayName} · ${topItem.name}` : displayName;
                item.innerHTML = `
                    <span class="picker-check">${isActive ? '&#10003;' : ''}</span>
                    <span>${htmlPicto(topItem.name, { tam: 18, clase: 'lista' })}${displayName}</span>
                    ${Number.isFinite(topItem.value) ? `<span style="color:var(--c-text-3);font-size:10px;margin-left:auto">${fmt(topItem.value)}</span>` : ''}
                `;
                item.addEventListener('click', () => {
                    _toggleSelectedItem(topItem.name);
                    _buildSelectionBar();
                    _updateQueryBarLabels(DataLoader.getMetadata());
                    _buildRPOptions();
                    _updateCurrentView();
                    _buildRPProducts();
                });
                listEl.appendChild(item);
            });

            if (matches.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'picker-empty';
                empty.textContent = t('Sin resultados');
                listEl.appendChild(empty);
            }
        });
    }
    _syncRightPanelState();
}

function _getProductPickerData(code, year, dataField, effectiveGeo) {
    const catId = State.get('activeCategory');
    const rankingField = dataField;

    if (catId === 'trade' && _isBilateralIndicator() && DataLoader.isBilateralLoaded?.()) {
        return _getBilateralProductPickerData(year);
    }

    let items = DataLoader.getItemRanking
        ? DataLoader.getItemRanking(code, year, rankingField, effectiveGeo)
        : [];
    const itemNames = _collectAvailableItemNames(code, rankingField, effectiveGeo);

    if (items.length === 0 && itemNames.length > 0) {
        items = _rankItemNamesByLatestValue(itemNames, code, rankingField, effectiveGeo);
    }

    return { items, itemNames, isBilateral: false };
}

function _getBilateralProductPickerData(year) {
    const { code, geo, element } = _getBilateralProductContext();
    const years = DataLoader.getBilateralYears ? DataLoader.getBilateralYears() : [];
    const yIdx = _closestYearIndex(years, year);
    const rawItems = DataLoader.getBilateralItems(code, element, geo) || {};
    const items = Object.entries(rawItems)
        .map(([name, series]) => {
            const partners = DataLoader.getBilateralItemPartners(code, element, name, geo) || {};
            const hasPartners = Object.values(partners).some(arr =>
                Array.isArray(arr) && arr.some(v => v != null && v > 0)
            );
            if (!hasPartners) return null;
            // Solo el año que se ve (Juan, 3-dic-2026: «top socios y top productos ¿están bien? creo que no»):
            // antes, si el año no tenía dato, se ponía el máximo de toda la serie y la lista mezclaba años.
            const currentValue = Array.isArray(series) && yIdx >= 0 ? series[yIdx] : null;
            return { code: name, name, value: Number.isFinite(currentValue) && currentValue > 0 ? currentValue : null };
        })
        .filter(Boolean);
    // «Top» = los del año con dato; el buscador y la selección siguen viendo todos (si no, mover el año borraría
    // un producto elegido que ese año no tiene socios).
    const delAnio = items
        .filter(item => item.value != null)
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

    return { items: delAnio, itemNames: items.map(item => item.name), isBilateral: true };
}

function _getBilateralProductContext() {
    const selected = State.get('selectedCountries') || [];
    const geoLevel = State.get('geoLevel');
    const activeIndicator = State.get('activeIndicator');
    const element = activeIndicator === 'bilateral_imports' ? 'import' : 'export';

    if (geoLevel === 'region' && selected.length > 0 && REGIONS[selected[0]]) {
        return { code: selected[0], geo: 'region', element };
    }
    if (selected.length > 0 && COUNTRIES[selected[0]]) {
        return { code: selected[0], geo: 'country', element };
    }
    return { code: 'latin_america', geo: 'region', element };
}

function _buildRPPartners() {
    const section = document.getElementById('rp-partners');
    const listEl = document.getElementById('rp-partner-list');
    const searchEl = document.getElementById('rp-partner-search');
    if (!section || !listEl) return;

    const show = State.get('activeCategory') === 'trade' && _isBilateralIndicator();
    section.style.display = show ? '' : 'none';
    if (!show) {
        _syncRightPanelState();
        return;
    }

    listEl.innerHTML = '';
    listEl.className = 'rp-list';

    if (!DataLoader.isBilateralLoaded?.()) {
        const empty = document.createElement('div');
        empty.className = 'picker-empty';
        empty.textContent = t('Cargando socios...');
        listEl.appendChild(empty);
        DataLoader.loadBilateral?.().then(() => {
            _buildRPPartners();
            _updateCurrentView();
        });
        _syncRightPanelState();
        return;
    }

    const selectedPartners = _getSelectedPartners();
    const selectedPartnerSet = new Set(selectedPartners);
    const partnerData = _getBilateralPartnerPickerData();
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'picker-item' + (selectedPartners.length === 0 ? ' selected' : '');
    allBtn.innerHTML = `<span class="picker-check">${selectedPartners.length === 0 ? '&#10003;' : ''}</span><span>${t('Top socios')}</span>`;
    allBtn.addEventListener('click', () => {
        _clearSelectedPartners();
        _buildSelectionBar();
        _buildRPPartners();
        _updateCurrentView();
    });
    listEl.appendChild(allBtn);

    const visibleTopNames = new Set(partnerData.slice(0, 20).map(item => item.name));
    const hiddenSelectedPartners = selectedPartners.filter(partner => !visibleTopNames.has(partner));
    if (hiddenSelectedPartners.length > 0) {
        const selectedTitle = document.createElement('div');
        selectedTitle.className = 'picker-region-title';
        selectedTitle.textContent = t('Seleccionado');
        listEl.appendChild(selectedTitle);
        hiddenSelectedPartners.forEach(partnerName => {
            listEl.appendChild(_createPartnerPickerItem(partnerName, null, true));
        });
    }

    const title = document.createElement('div');
    title.className = 'picker-region-title';
    title.textContent = t('Top socios');
    listEl.appendChild(title);
    partnerData.slice(0, 20).forEach(partner => {
        listEl.appendChild(_createPartnerPickerItem(
            partner.name,
            partner.value,
            selectedPartnerSet.has(partner.name)
        ));
    });

    if (searchEl) {
        const newSearch = searchEl.cloneNode(true);
        newSearch.value = '';
        searchEl.parentNode.replaceChild(newSearch, searchEl);
        newSearch.addEventListener('input', () => {
            const q = newSearch.value.trim().toLowerCase();
            if (!q) {
                _buildRPPartners();
                return;
            }
            const matches = partnerData
                .filter(partner => partner.name.toLowerCase().includes(q) || partnerLabel(partner.name).toLowerCase().includes(q))
                .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
                .slice(0, 80);
            listEl.innerHTML = '';
            listEl.appendChild(allBtn);
            const resultTitle = document.createElement('div');
            resultTitle.className = 'picker-region-title';
            resultTitle.textContent = matches.length ? t('Resultados') : t('Sin resultados');
            listEl.appendChild(resultTitle);
            matches.forEach(partner => {
                listEl.appendChild(_createPartnerPickerItem(
                    partner.name,
                    partner.value,
                    selectedPartnerSet.has(partner.name)
                ));
            });
        });
    }
    _syncRightPanelState();
}

function _createPartnerPickerItem(name, value, isSelected) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'picker-item' + (isSelected ? ' selected' : '');
    const displayName = partnerLabel(name);
    item.title = displayName !== name ? `${displayName} · ${name}` : displayName;
    item.innerHTML = `
        <span class="picker-check">${isSelected ? '&#10003;' : ''}</span>
        <span>${displayName}</span>
        ${Number.isFinite(value) ? `<span style="color:var(--c-text-3);font-size:10px;margin-left:auto">${value > 0 && value < 1 ? '<1' : fmt(value)}</span>` : ''}
    `;
    item.addEventListener('click', () => {
        _toggleSelectedPartner(name);
        _buildSelectionBar();
        _buildRPPartners();
        _updateCurrentView();
    });
    return item;
}

function _getBilateralPartnerPickerData() {
    const { code, geo, element } = _getBilateralProductContext();
    const years = DataLoader.getBilateralYears ? DataLoader.getBilateralYears() : [];
    const yIdx = _closestYearIndex(years, State.get('currentYear'));
    const productNames = _getSelectedItems();
    const valueByPartner = new Map();

    const addSeriesMap = (partners = {}) => {
        Object.entries(partners).forEach(([name, series]) => {
            if (name === 'Resto' || !Array.isArray(series)) return;
            // Solo el año que se ve; sin el máximo histórico de reserva (mezclaba años: Japón con el algodón de 1970).
            const value = yIdx >= 0 ? series[yIdx] : null;
            if (!Number.isFinite(value) || value <= 0) return;
            valueByPartner.set(name, (valueByPartner.get(name) || 0) + value);
        });
    };

    if (productNames.length > 0) {
        productNames.forEach(itemName => {
            addSeriesMap(DataLoader.getBilateralItemPartners(code, element, itemName, geo) || {});
        });
    } else {
        addSeriesMap(DataLoader.getBilateralPartners(code, element, geo) || {});
    }

    return [...valueByPartner.entries()]
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

function _closestYearIndex(years, year) {
    if (!Array.isArray(years) || years.length === 0) return -1;
    const clamped = Math.max(years[0], Math.min(years[years.length - 1], year));
    return years.indexOf(clamped);
}

function _rankItemNamesByLatestValue(itemNames, code, dataField, effectiveGeo) {
    const currentYear = State.get('currentYear');
    return itemNames
        .map(name => {
            const series = DataLoader.getItemTimeSeries
                ? DataLoader.getItemTimeSeries(code, name, dataField, effectiveGeo)
                : [];
            const current = series.find(d => d.year === currentYear && d.value != null);
            const latest = [...series].reverse().find(d => d.value != null && Number.isFinite(d.value));
            const value = current?.value ?? latest?.value ?? null;
            return { code: name, name, value };
        })
        .filter(item => Number.isFinite(item.value))
        .sort((a, b) => b.value - a.value);
}

function _topItemsHeader(catId) {
    if (catId === 'livestock') return t('Top especies');
    if (catId === 'landuse') return t('Top usos');
    if (catId === 'labor') return t('Top tipos');
    return t('Top productos');
}

function _itemChipKindLabel() {
    const facet = ITEM_FACET_LABEL[State.get('activeCategory')] || 'producto';
    if (facet === 'especie') return t('Especie');
    if (facet === 'uso') return t('Uso');
    if (facet === 'tipo') return t('Tipo');
    return t('Producto');
}

function _collectAvailableItemNames(code, dataField, effectiveGeo) {
    if (!DataLoader.getItemNames) return [];

    const names = new Set();
    const addFrom = (entityCode, geoLevel) => {
        (DataLoader.getItemNames(entityCode, dataField, geoLevel) || []).forEach(name => {
            if (name) names.add(name);
        });
    };

    addFrom(code, effectiveGeo);

    // Comercio needs the full loaded product catalogue, not only the current
    // territory's visible top products.
    if (State.get('activeCategory') === 'trade') {
        (DataLoader.getCountryCodes ? DataLoader.getCountryCodes() : Object.keys(COUNTRIES)).forEach(iso3 => {
            addFrom(iso3, 'country');
        });
        ['latin_america', ...Object.keys(REGIONS)].forEach(regionId => {
            addFrom(regionId, 'region');
        });
    }

    return [...names];
}

function _buildRPTerritories() {
    const levelPillsEl = document.getElementById('rp-level-pills');
    const listEl = document.getElementById('rp-territory-list');
    const searchEl = document.getElementById('rp-territory-search');
    if (!listEl) return;

    const activeView = State.get('activeView');
    const bilateralMode = activeView === 'bilateral' || State.get('activeIndicator')?.startsWith('bilateral_');
    // Hide search box in map view (countries selected by clicking map)
    const searchParent = searchEl?.parentElement;
    if (searchParent) searchParent.style.display = (activeView === 'map' || activeView === 'bilateral') ? 'none' : '';

    // -- Level pills --
    if (levelPillsEl) {
        levelPillsEl.innerHTML = '';
        levelPillsEl.className = 'rp-level-pills';

        const geoLevel = State.get('geoLevel');
        const activeCategory = State.get('activeCategory');
        const subnationalSupported = _subnationalEnabled() && (activeCategory === 'agriculture' || activeCategory === 'livestock');
        const isBilateral = bilateralMode;

        const levels = [
            { id: 'country', label: t('Países') },
            { id: 'region', label: t('Regiones') },
            { id: 'subnational', label: t('Subnacional') },
        ];

        levels.forEach(lv => {
            if (lv.id === 'subnational' && (!subnationalSupported || isBilateral)) return;   // regla: sin botones apagados
            const pill = document.createElement('button');
            pill.className = 'rp-level-pill';
            pill.dataset.level = lv.id;
            if (lv.id === geoLevel) pill.classList.add('active');
            if (lv.id === 'subnational' && (!subnationalSupported || isBilateral)) {
                pill.disabled = true;
                pill.title = isBilateral ? t('No disponible en modo bilateral') : t('Disponible para Cultivos y Uso del suelo');
            }
            pill.textContent = lv.label;

            pill.addEventListener('click', () => {
                if (pill.disabled) return;
                // Clicking a level pill always behaves as a "reset to that level":
                // clear any selection (so the map shows the full picture) and
                // force a re-render even if we're already on that level.
                const target = lv.id;
                const cur = State.get('geoLevel');
                const hadSelection = State.get('selectedCountries').length > 0;

                if (target !== cur) {
                    // _onGeoLevelChange will clear countries + update views
                    State.set('geoLevel', target);
                } else if (hadSelection) {
                    State.clearCountries();
                } else {
                    _updateCurrentView();
                }
                _buildRPTerritories();
            });
            levelPillsEl.appendChild(pill);
        });
    }

    // -- Territory list --
    listEl.innerHTML = '';
    listEl.className = 'rp-list';

    const selected = State.get('selectedCountries');
    const geoLevel = State.get('geoLevel');
    if (bilateralMode && selected.length > 1) {
        State.setCountries([selected[0]]);
        return;
    }

    if (activeView === 'map' && !bilateralMode) {
        const note = document.createElement('div');
        note.className = 'territory-map-note';
        const modeLabel = geoLevel === 'region'
            ? t('regiones')
            : geoLevel === 'subnational'
                ? t('unidades subnacionales')
                : t('países');
        note.innerHTML = `
            <strong>${modeLabel}</strong>
            <span>${t('En mapa, usa estos tres botones para cambiar el nivel y selecciona territorios directamente sobre el mapa.')}</span>
        `;
        listEl.appendChild(note);
        _syncRightPanelState();
        return;
    }

    if (geoLevel === 'subnational') {
        // Show all countries; where admin1 data are missing, the map falls
        // back to the national value for that country.
        const indicator = _getCurrentDataField();
        const subCountries = DataLoader.getSubnationalCountries(indicator);
        const allCountries = DataLoader.getCountryCodes ? DataLoader.getCountryCodes() : Object.keys(COUNTRIES);
        if (subCountries.length === 0) {
            const note = document.createElement('div');
            note.style.cssText = 'padding:8px 14px;color:#A89888;font-size:11px;';
            note.textContent = t('Sin desglose subnacional para este indicador: se muestran valores nacionales.');
            listEl.appendChild(note);
        }

        const title = document.createElement('div');
        title.className = 'picker-region-title';
        title.textContent = activeView === 'trend' ? t('Países con unidades subnacionales') : t('Países');
        listEl.appendChild(title);

        const visibleCountries = activeView === 'trend'
            ? allCountries.filter(iso3 => subCountries.includes(iso3))
            : allCountries;
        if (activeView === 'trend' && visibleCountries.length === 0) {
            const note = document.createElement('div');
            note.className = 'territory-map-note';
            note.innerHTML = `<strong>${t('Sin desglose')}</strong><span>${t('No hay series subnacionales para este indicador.')}</span>`;
            listEl.appendChild(note);
        }

        visibleCountries.forEach(iso3 => {
            const isSelected = selected.includes(iso3);
            const hasSub = subCountries.includes(iso3);
            const admin1Names = hasSub ? DataLoader.getAdmin1Names(iso3).sort((a, b) => a.localeCompare(b)) : [];

            if (activeView === 'trend' && hasSub) {
                const details = document.createElement('details');
                details.className = 'subnational-country' + (isSelected ? ' selected' : '');
                if (isSelected) details.open = true;
                details.innerHTML = `
                    <summary>
                        <span class="subnational-country-name">${DataLoader.getCountryName(iso3)}</span>
                        <span class="subnational-count">${t('{n} uds', { n: admin1Names.length })}</span>
                    </summary>
                    <div class="subnational-actions">
                        <button type="button" class="subnational-action${isSelected ? ' active' : ''}" data-action="all">${t('Todos')}</button>
                        <button type="button" class="subnational-action" data-action="clear">${t('Borrar')}</button>
                    </div>
                    <div class="subnational-admin-list">
                        ${admin1Names.map(name => `<span class="subnational-admin-item">${name}</span>`).join('')}
                    </div>
                `;
                details.querySelector('[data-action="all"]')?.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    State.setCountries([iso3]);
                    _buildRPTerritories();
                    _updateCurrentView();
                });
                details.querySelector('[data-action="clear"]')?.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (isSelected) State.clearCountries();
                    else _buildRPTerritories();
                    _updateCurrentView();
                });
                listEl.appendChild(details);
            } else {
                const item = document.createElement('div');
                item.className = 'picker-item' + (isSelected ? ' selected' : '');
                item.innerHTML = `
                    <span class="picker-check">${isSelected ? '&#10003;' : ''}</span>
                    <span>${DataLoader.getCountryName(iso3)}</span>
                    <span style="color:#A89888;font-size:11px;margin-left:auto">${hasSub ? t('{n} uds', { n: admin1Names.length }) : t('nacional')}</span>
                `;
                item.addEventListener('click', () => {
                    State.setCountries(isSelected ? [] : [iso3]);
                    _buildRPTerritories();
                });
                listEl.appendChild(item);
            }
        });
    } else if (geoLevel === 'country') {
        const allCountryCodes = Object.values(REGIONS).flatMap(reg => reg.countries);
        _appendTerritoryActions(listEl, [
            {
                label: t('Seleccionar todos'),
                active: selected.length === allCountryCodes.length,
                onClick: () => {
                    if (bilateralMode) State.clearCountries();
                    else State.setCountries(allCountryCodes);
                    _buildRPTerritories();
                    if (bilateralMode) _updateCurrentView();
                },
            },
            {
                label: t('Limpiar'),
                active: selected.length === 0,
                onClick: () => {
                    State.clearCountries();
                    _buildRPTerritories();
                    _updateCurrentView();
                },
            },
        ]);

        if (bilateralMode) {
            const actionButtons = listEl.querySelectorAll('.territory-actions button');
            if (actionButtons.length > 1) actionButtons[1].remove();
        }

        // Group countries by region
        for (const [regId, reg] of Object.entries(REGIONS)) {
            const title = document.createElement('div');
            title.className = 'picker-region-title region-shortcut';
            title.innerHTML = `<span>${reg.label}</span><button type="button">${t('Ver región')}</button>`;
            title.querySelector('button').addEventListener('click', (event) => {
                event.stopPropagation();
                State.set('geoLevel', 'region');
                State.setCountries([regId]);
                _buildRPTerritories();
                _updateCurrentView();
            });
            listEl.appendChild(title);

            reg.countries.forEach(iso3 => {
                const item = document.createElement('div');
                const isSelected = selected.includes(iso3);
                item.className = 'picker-item' + (isSelected ? ' selected' : '');
                item.innerHTML = `
                    <span class="picker-check">${isSelected ? '&#10003;' : ''}</span>
                    <span>${DataLoader.getCountryName(iso3)}</span>
                `;
                item.addEventListener('click', () => {
                    if (bilateralMode) {
                        if (isSelected && selected.length === 1) State.clearCountries();
                        else State.setCountries([iso3]);
                    } else if (selected.includes('latin_america')) {
                        State.setCountries([iso3]);
                    } else {
                        State.toggleCountry(iso3);
                    }
                    // toggleCountry triggers _buildSelectionBar via subscription,
                    // which calls _updateCurrentView. Rebuild territory list too.
                    _buildRPTerritories();
                    if (bilateralMode) _updateCurrentView();
                });
                listEl.appendChild(item);
            });
        }
    } else if (geoLevel === 'region') {
        const allRegionIds = Object.keys(REGIONS);
        const allRegionsSelected = selected.length === 0
            || (selected.length === allRegionIds.length && allRegionIds.every(id => selected.includes(id)));
        const actions = [];
        if (activeView === 'trend') {
            actions.push({
                label: t('Toda América Latina'),
                active: selected.length === 1 && selected[0] === 'latin_america',
                onClick: () => {
                    State.setCountries(['latin_america']);
                    _buildRPTerritories();
                    _updateCurrentView();
                },
            });
        }
        actions.push({
            label: t('Seleccionar todas'),
            active: allRegionsSelected,
            onClick: () => {
                State.setCountries(allRegionIds);
                _buildRPTerritories();
                _updateCurrentView();
            },
        });
        _appendTerritoryActions(listEl, actions);

        // Show regions
        for (const [regId, reg] of Object.entries(REGIONS)) {
            const item = document.createElement('div');
            const isSelected = selected.includes(regId);
            item.className = 'picker-item' + (isSelected ? ' selected' : '');
            item.innerHTML = `
                <span class="picker-check">${isSelected ? '&#10003;' : ''}</span>
                <span>${reg.label}</span>
            `;
            item.addEventListener('click', () => {
                if (selected.includes(regId)) {
                    State.removeCountry(regId);
                } else if (selected.includes('latin_america')) {
                    State.setCountries([regId]);
                } else {
                    if (bilateralMode) State.setCountries([regId]);
                    else State.addCountry(regId);
                }
                _buildRPTerritories();
                if (bilateralMode) _updateCurrentView();
            });
            listEl.appendChild(item);
        }
    }

    // Search filter
    if (searchEl) {
        const newSearch = searchEl.cloneNode(true);
        searchEl.parentNode.replaceChild(newSearch, searchEl);
        newSearch.addEventListener('input', () => {
            const q = newSearch.value.toLowerCase();
            listEl.querySelectorAll('.picker-item, .subnational-country').forEach(item => {
                const name = item.textContent.toLowerCase();
                item.style.display = name.includes(q) ? '' : 'none';
            });
        });
    }
    _syncRightPanelState();
}

function _appendTerritoryActions(listEl, actions) {
    const row = document.createElement('div');
    row.className = 'territory-actions';
    actions.forEach(action => {
        if (action.active) return;   // ya esta en ese estado: el boton no haria nada
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'territory-action';
        btn.textContent = action.label;
        btn.addEventListener('click', action.onClick);
        row.appendChild(btn);
    });
    listEl.appendChild(row);
}

function _createTradeIndicatorSelector(cat, meta) {
    const grid = document.createElement('div');
    grid.className = 'trade-indicator-grid';
    (cat.indicatorGroups || []).forEach(ig => {
        const enabled = (ig.indicators || []).filter(ind => ind.enabled);
        if (!enabled.length) return;
        const card = document.createElement('div');
        const groupActive = enabled.some(ind => ind.id === State.get('activeIndicator'));
        card.className = 'trade-indicator-card' + (groupActive ? ' active' : '');
        card.innerHTML = `<div class="trade-indicator-title">${ig.label}</div>`;
        enabled.forEach(ind => {
            const isActive = ind.id === State.get('activeIndicator');
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'trade-indicator-option' + (isActive ? ' selected' : '');
            item.innerHTML = `<span class="picker-check">${isActive ? '&#10003;' : ''}</span><span>${ind.label}</span>`;
            item.addEventListener('click', () => {
                State.set('activeIndicator', ind.id);
                _updateQueryBarLabels(meta);
                _buildRPOptions(meta);
            });
            card.appendChild(item);
        });
        grid.appendChild(card);
    });
    return grid;
}

function _footprintIndicatorParts(indicatorId = State.get('activeIndicator')) {
    const [dimension, flow] = String(indicatorId || '').split('_');
    return {
        dimension: FOOTPRINT_DIMENSIONS.some(d => d.id === dimension) ? dimension : 'land',
        flow: FOOTPRINT_FLOWS.some(f => f.id === flow) ? flow : 'footprint',
    };
}

function _setFootprintIndicator(dimension, flow, meta) {
    State.set('activeIndicator', `${dimension}_${flow}`);
    _updateQueryBarLabels(meta);
    _buildRPOptions(meta);
    _updateCurrentView();
}

function _createFootprintIndicatorControls(meta) {
    const wrap = document.createElement('div');
    wrap.className = 'rp-footprint-controls';
    const parts = _footprintIndicatorParts();

    wrap.appendChild(_createRPOptionRow(t('Dimensión'), _createRPPills(
        FOOTPRINT_DIMENSIONS,
        parts.dimension,
        dimension => _setFootprintIndicator(dimension, parts.flow, meta),
        'rp-pills-compact'
    )));

    wrap.appendChild(_createRPOptionRow(t('Flujo'), _createRPPills(
        FOOTPRINT_FLOWS,
        parts.flow,
        flow => _setFootprintIndicator(parts.dimension, flow, meta),
        'rp-pills-compact'
    )));

    return wrap;
}

function _createRPGroup(title) {
    const group = document.createElement('div');
    group.className = 'rp-group';
    const titleEl = document.createElement('div');
    titleEl.className = 'rp-group-title';
    titleEl.textContent = title;
    group.appendChild(titleEl);
    return group;
}

function _createRPOptionRow(label, control) {
    const row = document.createElement('div');
    row.className = 'rp-option-row';
    const labelEl = document.createElement('div');
    labelEl.className = 'rp-option-label';
    labelEl.textContent = label;
    row.appendChild(labelEl);
    row.appendChild(control);
    return row;
}

function _getActiveIndicator(meta) {
    const cat = meta?.categories?.find(c => c.id === State.get('activeCategory'));
    if (!cat) return null;
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators || []) {
            if (ind.id === State.get('activeIndicator')) return ind;
        }
    }
    return null;
}

function _canUseLogScale(meta) {
    const ind = _getActiveIndicator(meta);
    const axisMode = State.get('axisMode');
    if (!ind) return false;
    if (axisMode === 'pct_total' || axisMode === 'pct_territory' || axisMode === 'index') return false;
    const unit = String(ind.unit || '').toLowerCase();
    const id = String(ind.id || '').toLowerCase();
    if (unit.includes('%') || id.includes('share')) return false;
    if (unit.includes('Índice') || unit.includes('indice') || unit === '0-2' || unit === '0/1') return false;
    if (['land_gini', 'gini_disp', 'gini_mkt', 'reform_intensity', 'reform_binary'].includes(id)) return false;
    if (_isNonAdditiveIndicator(ind)) return false;
    return true;
}

function _isNonAdditiveIndicator(ind) {
    if (!ind) return false;
    if (_isBalanceIndicator(ind)) return true;

    const unit = String(ind.unit || '').toLowerCase();
    const id = String(ind.id || '').toLowerCase();
    const field = String(ind.dataField || '').toLowerCase();
    const text = `${id} ${field}`;

    // Only block stacking for indicators where summing is *mathematically*
    // meaningless: shares/percentages and pure indices. For everything else
    // (yields, intensities, per-capita, etc.) we let the user choose — even
    // if stacking is unusual, the toggle should appear so the user can
    // explore the data without surprises.
    if (unit.includes('%')) return true;
    if (_isRatioIndicator(ind)) return true;   // t/ha: sumar o apilar rendimientos no tiene sentido
    if (unit === 'index100' || unit.includes('índice') || unit.includes('indice')) return true;
    if (unit === '0-2' || unit === '0/1') return true;
    if (/\b(gini|share)\b/.test(text)) return true;
    return false;
}

function _canUseRelativeMetric(ind) {
    return !!ind && !_isNonAdditiveIndicator(ind);
}

function _canUseIndexMetric(ind) {
    return !!ind && (!_isNonAdditiveIndicator(ind) || _isRatioIndicator(ind)) && !_isBalanceIndicator(ind);
}

function _isRatioIndicator(ind) {
    if (!ind) return false;
    const unit = String(ind.unit || '').toLowerCase();
    return /\/(ha|año|ano|hab|cap)/.test(unit) || ind.id === 'yield';
}

function _canUseStackedTrend(ind) {
    const axisMode = State.get('axisMode') || 'absolute';
    return !!ind && axisMode !== 'index' && !_isNonAdditiveIndicator(ind);
}

function _isBalanceIndicator(ind) {
    if (!ind) return false;
    return ind.id?.includes('balance') || ind.dataField?.includes('balance');
}

function _createRPPills(options, activeId, onChange, className = '') {
    const wrap = document.createElement('div');
    wrap.className = 'rp-pills' + (className ? ` ${className}` : '');
    options.filter(opt => !opt.disabled).forEach(opt => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rp-pill' + (String(opt.id) === String(activeId) ? ' active' : '');
        btn.dataset.value = opt.id;
        btn.disabled = !!opt.disabled;
        btn.title = opt.title || opt.label;
        btn.setAttribute('aria-label', opt.label);
        const label = opt.shortLabel || opt.label;
        btn.innerHTML = `${opt.icon ? `<span class="rp-pill-icon">${opt.icon}</span>` : ''}<span>${_escapeHtml(label)}</span>`;
        btn.addEventListener('click', () => {
            if (btn.disabled || btn.classList.contains('active')) return;
            wrap.querySelectorAll('.rp-pill').forEach(el => el.classList.remove('active'));
            btn.classList.add('active');
            onChange(opt.id);
        });
        wrap.appendChild(btn);
    });
    return wrap;
}

function _createRPSelect(options, activeId, onChange) {
    const select = document.createElement('select');
    select.className = 'rp-select';
    options.forEach(opt => {
        const option = document.createElement('option');
        option.value = opt.id;
        option.textContent = opt.label;
        option.disabled = !!opt.disabled;
        if (opt.title) option.title = opt.title;
        select.appendChild(option);
    });
    select.value = activeId;
    if (select.value !== String(activeId)) {
        const firstEnabled = options.find(opt => !opt.disabled);
        if (firstEnabled) select.value = firstEnabled.id;
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

function _getCurrentDataField() {
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return 'production';
    const activeUnit = State.get('activeUnit');
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.id === State.get('activeIndicator')) {
                if (activeUnit === 'GJ' && ind.dataFieldGJ) return ind.dataFieldGJ;
                return ind.dataField;
            }
        }
    }
    return 'production';
}

function _mapUnitToIndicator(unit) {
    // Map unit to the matching indicator using metadata unitMap
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat || !cat.unitMap) return;

    const unitInfo = cat.unitMap[unit];
    if (!unitInfo) return;

    // Find matching indicator by dataField
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.dataField === unitInfo.dataField) {
                State.set('activeIndicator', ind.id);
                document.querySelectorAll('.ind-btn').forEach(b => {
                    b.classList.toggle('active', b.dataset.indicator === ind.id);
                });
                _updateCurrentView();
                return;
            }
        }
    }
}

/* -----------------------------------------------
   Year range helper - restricts timeline to actual data bounds
   ----------------------------------------------- */
function _visibleTrendYearRange(dataField) {
    if (State.get('activeView') !== 'trend') return null;
    const selected = State.get('selectedCountries') || [];
    if (!selected.length || !DataLoader.getTimeSeries) return null;

    const geoLevel = State.get('geoLevel') || 'country';
    const values = [];
    selected.forEach(code => {
        const seriesGeo = geoLevel === 'country' && (code === 'latin_america' || REGIONS[code])
            ? 'region'
            : geoLevel;
        const series = DataLoader.getTimeSeries(code, dataField, seriesGeo) || [];
        series.forEach(d => {
            const year = Number(d?.year);
            const value = Number(d?.value);
            if (Number.isFinite(year) && d?.value != null && Number.isFinite(value)) values.push(year);
        });
    });

    if (!values.length) return null;
    const start = Math.min(...values);
    const end = Math.max(...values);
    return end > start ? [start, end] : null;
}

function _updateYearRangeFromData() {
    const dataField = _getCurrentDataField();
    const effectiveRange = _visibleTrendYearRange(dataField) || DataLoader.getEffectiveYearRange(dataField);
    if (effectiveRange) {
        State.set('yearRange', effectiveRange);
        // Clamp currentYear to the effective range
        const cur = State.get('currentYear');
        if (cur < effectiveRange[0]) State.set('currentYear', effectiveRange[0]);
        if (cur > effectiveRange[1]) State.set('currentYear', effectiveRange[1]);
    } else {
        // Fallback: use full category year range
        const years = DataLoader.getYears();
        if (years && years.length > 0) {
            State.set('yearRange', [years[0], years[years.length - 1]]);
            const cur = State.get('currentYear');
            if (cur > years[years.length - 1]) State.set('currentYear', years[years.length - 1]);
        }
    }
}

/* -----------------------------------------------
   Event handlers
   ----------------------------------------------- */
async function _onCategoryChange(meta) {
    const catId = State.get('activeCategory');
    const changeSeq = ++_categoryChangeSeq;
    const hadCompareMode = State.get('compareMode');
    const catLabel = document.getElementById('category-label');
    const cat = meta.categories.find(c => c.id === catId);
    if (catLabel && cat) catLabel.textContent = cat.label;

    // Block intermediate view updates while we load data and update state
    _categoryChanging = true;

    try {
        hideTooltip();
        _clearMapLegend();

        // Reset cross-category state before any rebuild can happen. Otherwise
        // a category can inherit impossible combinations such as Sugar cane + GJ.
        _clearSelectedItems();
        State.set('axisMode', 'absolute');
        State.set('scaleType', 'linear');
        State.set('chartType', 'lines');
        State.set('chartLayout', 'overlay');
        State.set('compareMode', false);
        State.set('activeUnit', cat?.unitOptions?.[0]?.id || cat?.defaultUnit || 'toneladas');
        if (State.get('selectedCountries').length > 0) State.clearCountries();

        // Subnacional: cultivos y ganado (2-dic-2026; el suelo por provincias de la 1.11 no está rehecho)
        if (!['agriculture', 'livestock'].includes(catId) && State.get('geoLevel') === 'subnational') {
            State.set('geoLevel', 'country');
        }

        // Set default indicator immediately so labels/options belong to the new category.
        if (cat && cat.indicatorGroups && cat.indicatorGroups.length > 0) {
            const firstInd = _defaultIndicator(cat, false);
            if (firstInd) State.set('activeIndicator', firstInd.id);
        }

        _updateQueryBarLabels(meta);
        _buildIndicatorPanel(meta);
        _buildSelectionBar();
        _buildRPOptions(meta);
        _buildRPProducts();
        _buildRPPartners();
        _buildRPTerritories();

        // Always ensure category data is loaded before final data-dependent panels.
        const loaded = await DataLoader.loadCategory(catId);
        if (!loaded) console.warn(`[CATEGORY] No data loaded for ${catId}`);
        if (State.get('geoLevel') === 'subnational' && _subnationalEnabled()) await DataLoader.loadSubnational(catId);

        // Bail out if the user switched again while we were loading
        if (State.get('activeCategory') !== catId || changeSeq !== _categoryChangeSeq) return;

        // Set default indicator for this category (before year range calc so field is known)
        if (cat && cat.indicatorGroups && cat.indicatorGroups.length > 0) {
            const firstInd = _defaultIndicator(cat, true);
            if (firstInd) State.set('activeIndicator', firstInd.id);
        }

        // Update year range based on actual data availability for the current indicator
        _updateYearRangeFromData();
        const effectiveRange = State.get('yearRange');
        if (effectiveRange) {
            State.set('startYear', effectiveRange[0]);
            if (hadCompareMode) State.set('currentYear', effectiveRange[1]);
        }

        // Unit back to the category default. Items were already cleared synchronously above, before the await;
        // clearing them again here erased the products a shared link had just restored (enlace bilateral con
        // producto que lo perdía al cargar).
        State.set('activeUnit', cat?.unitOptions?.[0]?.id || cat?.defaultUnit || 'toneladas');

        // Subnacional: cultivos y ganado (2-dic-2026; el suelo por provincias de la 1.11 no está rehecho)
        if (!['agriculture', 'livestock'].includes(catId) && State.get('geoLevel') === 'subnational') {
            State.set('geoLevel', 'country');
        }

        // Update view tabs for this category
        _buildTopViews();

        _updateSidebarActiveState();

        _buildIndicatorPanel(meta);
        _buildSelectionBar();
        _buildRPOptions(meta);
        _buildRPProducts();
        _buildRPTerritories();
    } catch (err) {
        console.error(`[CATEGORY] Failed to switch to ${catId}:`, err);
    } finally {
        // Unblock view updates
        _categoryChanging = false;
    }

    // Final check: only update views if this is still the active category
    if (State.get('activeCategory') === catId && changeSeq === _categoryChangeSeq) {
        updateTimeline();
        _updateAllViews();
    }
}

/** Clamp the current year and range to the years the bilateral matrix actually covers. */
function _clampYearToBilateralRange() {
    const bYears = DataLoader.getBilateralYears();
    if (!bYears.length) return;
    const first = bYears[0], last = bYears[bYears.length - 1];
    const cur = State.get('currentYear');
    if (cur < first) State.set('currentYear', first);
    if (cur > last) State.set('currentYear', last);
    State.set('yearRange', [first, last]);
}

function _onIndicatorChange() {
    _updateQueryBarLabels(DataLoader.getMetadata());
    _clearMapLegend();
    if (_categoryChanging) return;
    const ind = State.get('activeIndicator');
    if (State.get('activeCategory') === 'livestock' && _getSelectedItems().length) _clearSelectedItems();
    const isBilateral = ind?.startsWith('bilateral_');
    const enteringBilateral = isBilateral && State.get('activeView') !== 'bilateral';
    if (!isBilateral && _getSelectedPartners().length > 0) _clearSelectedPartners();

    // Update year range for the new indicator's actual data availability
    _updateYearRangeFromData();

    if (isBilateral) {
        if (enteringBilateral) document.getElementById('rp-options')?.classList.remove('collapsed');
        if (enteringBilateral && State.get('selectedCountries').length > 0) {
            State.clearCountries();
        }
        // bilateral.json is fetched here, not with the trade category, because it is 10.4 MB
        // and nothing outside these indicators reads it. Until it lands its year list is
        // empty, so the clamp below is re-applied when the fetch resolves.
        if (!DataLoader.isBilateralLoaded?.()) {
            DataLoader.loadBilateral?.().then(() => {
                if (!State.get('activeIndicator')?.startsWith('bilateral_')) return;
                _clampYearToBilateralRange();
                _buildRPProducts();
                _buildRPPartners();
                _updateCurrentView();
                updateTimeline();
            });
        }
        _clampYearToBilateralRange();
        if (State.get('activeView') !== 'bilateral') {
            State.set('activeView', 'bilateral');
            _buildTopViews();
        } else {
            _updateCurrentView();
        }
    } else if (!isBilateral && State.get('activeView') === 'bilateral') {
        _clearSelectedPartners();
        State.set('activeView', 'map');
        _buildTopViews();
    } else {
        _buildTopViews();
        _updateCurrentView();
    }
    _buildRPOptions();
    _buildRPProducts();
    _buildRPPartners();
    _buildRPTerritories();
    updateTimeline();
}

function _onYearChange(year) {
    if (State.get('activeView') === 'map') requestAnimationFrame(_updateMapHeadline);
    document.getElementById('tl-year').textContent = year;
    document.getElementById('map-year').textContent = year;
    const bYear = document.getElementById('bilateral-year');
    if (bYear) bYear.textContent = year;
    if (_isBilateralIndicator()) _buildRPPartners();
    _rehacerProductosDelAnio();
    _updateCurrentView();
}

/* Las cifras de «Top productos» son las del año: al moverlo se rehace la lista (con pausa, por la línea del tiempo
   animada) salvo mientras se escribe en el buscador, que se respeta. */
let _rpProdTimer = null;
function _rehacerProductosDelAnio() {
    clearTimeout(_rpProdTimer);
    _rpProdTimer = setTimeout(() => {
        const q = document.getElementById('rp-product-search');
        if (q && q.value.trim()) return;
        _buildRPProducts();
    }, 180);
}

async function _onGeoLevelChange() {
    const geoLevel = State.get('geoLevel');
    State.clearCountries();

    // Lazy-load subnational data when first entering subnational mode
    if (geoLevel === 'subnational' && !DataLoader.isSubnationalLoaded()) {
        await DataLoader.loadSubnational();
    }

    // Rebuild view buttons (availability changes by geo level)
    _buildTopViews();
    // Some right-panel options depend on geoLevel (subnational pill, métrica
    // suboptions). Rebuild them so the user sees a fresh, consistent panel.
    _buildRPOptions();
    _buildRPPartners();
    _buildRPTerritories();
    _updateAllViews();

    // Force re-render after DOM reflow for subnational (timing safety net)
    if (geoLevel === 'subnational') {
        requestAnimationFrame(() => _updateAllViews());
    }
}

function _updateCurrentView() {
    if (_categoryChanging) return;
    const view = State.get('activeView');
    switch (view) {
        case 'map': updateMapView(); break;
        case 'trend': updateTrendView(); break;
        case 'treemap': updateTreemapView(); break;
        case 'ranking': updateRankingView(); break;
        case 'table': updateTableView(); break;
        case 'bilateral': updateBilateralView(); break;
        case 'country': updateCountryProfileView(); break;
        case 'wiki': updateWikiView(); break;
    }
    // Keep the paired trend chart in sync when split layout is on
    if (view === 'map' && _isSplitActive()) updateTrendView();
    _updateMapHeadline();
    _renderPctGapNote();
}

/* «% del producto en AL» sin total de America Latina en la base (coordinador, 1-dic-2026): el visor no inventa el
   denominador; esas casillas quedan en hueco y esta nota dice cuantas quedan fuera. El ranking por producto lleva
   su propia nota. */
function _renderPctGapNote() {
    const row = document.getElementById('v5-selrow');
    if (!row) return;
    let note = document.getElementById('pct-gap-note');
    const view = State.get('activeView');
    const gaps = ['map', 'trend', 'ranking', 'table'].includes(view) && !_isBilateralIndicator()
        && typeof DataLoader.getPctTotalGaps === 'function'
        ? DataLoader.getPctTotalGaps(State.get('currentYear'), _getCurrentDataField())
        : [];
    if (!gaps.length) {
        if (note) note.hidden = true;
        return;
    }
    if (!note) {
        note = document.createElement('p');
        note.id = 'pct-gap-note';
        note.className = 'pct-gap-note';
        note.setAttribute('role', 'status');
        row.appendChild(note);
    }
    const plural = n => t(n === 1 ? '{n} territorio' : '{n} territorios', { n });
    const parts = gaps.map(g => tt(`${_escapeHtml(shortItemLabel(g.item))} (${plural(g.n)} con dato en ${State.get('currentYear')} quedan fuera)`,
        `${_escapeHtml(shortItemLabel(g.item))} (${plural(g.n)} with data in ${State.get('currentYear')} left out)`));
    note.innerHTML = tt(`<b>Sin total de AL</b> en la base para ${parts.join('; ')}: con «% del producto en AL» esas casillas quedan en hueco. El visor no suma los productos de cada país para inventar el denominador.`,
        `<b>No LA total</b> in the database for ${parts.join('; ')}: with “% of the product in LA” those cells are left as gaps. The viewer does not add up each country's products to invent the denominator.`);
    note.hidden = false;
}

/* Titular del mapa (como el de Andalucia): el total de America Latina en el ano elegido y su serie.
   Solo con valores absolutos y a nivel de pais o region; la cifra es la de la base (suma de paises
   o agregado declarado), el visor no calcula nada nuevo. */
function _updateMapHeadline() {
    const box = document.getElementById('v5-headline');
    if (!box) return;
    const meta = DataLoader.getMetadata();
    const cat = meta?.categories?.find(c => c.id === State.get('activeCategory'));
    const ind = _getActiveIndicator(meta);
    const ok = State.get('activeView') === 'map' && State.get('geoLevel') !== 'subnational'
        && (State.get('axisMode') || 'absolute') === 'absolute' && ind && !ind.id?.startsWith('bilateral_') && !_isBalanceIndicator(ind);
    let serie = [];
    if (ok) {
        try { serie = DataLoader.getTimeSeries('latin_america', _getCurrentDataField(), 'region') || []; } catch (e) { serie = []; }
    }
    if (!ok || serie.length < 2) { box.hidden = true; return; }
    const year = State.get('currentYear');
    const punto = serie.find(d => d.year === year);
    const unit = _indicatorUnitLabel(cat, ind);
    const items = _getSelectedItems();
    document.getElementById('v5-headline-k').textContent = t('América Latina')
        + (items.length === 1 ? ' · ' + shortItemLabel(items[0]) : '')
        + (_isRatioIndicator(ind) ? ' · ' + t('agregado') : ' · ' + t('total'));
    document.getElementById('v5-headline-v').textContent = punto ? (_isRatioIndicator(ind) ? punto.value.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : fmt(punto.value)) : t('sin dato');
    document.getElementById('v5-headline-u').textContent = punto ? (unit || '') : '';
    // Regla «0 o NA»: si ese año suman menos paises que los 19, se dice cuantos
    let nota = document.getElementById('v5-headline-n');
    if (!nota) {
        nota = document.createElement('p');
        nota.id = 'v5-headline-n';
        nota.className = 'v5-headline__n';
        document.querySelector('#v5-headline .v5-headline__v')?.after(nota);
    }
    const cnt = punto ? DataLoader.getAggregateCount('latin_america', year, _getCurrentDataField(), 'region') : null;
    nota.textContent = cnt ? t('suma de {n} de {N} países con dato', cnt) : '';
    nota.hidden = !cnt;
    document.getElementById('v5-headline-r').textContent = `${serie[0].year}–${serie[serie.length - 1].year}`;
    const svg = d3.select('#v5-headline-spark');
    svg.selectAll('*').remove();
    const x = d3.scaleLinear().domain(d3.extent(serie, d => d.year)).range([2, 238]);
    const y = d3.scaleLinear().domain([0, d3.max(serie, d => d.value) || 1]).range([44, 4]);
    const area = d3.area().x(d => x(d.year)).y0(44).y1(d => y(d.value)).curve(d3.curveMonotoneX);
    const line = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveMonotoneX);
    const pasado = serie.filter(d => d.year <= year);
    svg.append('path').datum(serie).attr('d', line).attr('class', 'v5-spark__todo');
    if (pasado.length > 1) {
        svg.append('path').datum(pasado).attr('d', area).attr('class', 'v5-spark__area');
        svg.append('path').datum(pasado).attr('d', line).attr('class', 'v5-spark__linea');
    }
    if (punto) svg.append('circle').attr('cx', x(punto.year)).attr('cy', y(punto.value)).attr('r', 3.2).attr('class', 'v5-spark__punto');
    box.hidden = false;
}

function _updateAllViews() {
    if (_categoryChanging) return;   // defer until category switch completes
    updateTimeline();
    _updateCurrentView();
    _updateMapCaption();
}

/* -----------------------------------------------
   Download export
   ----------------------------------------------- */

function _getDownloadContext() {
    const meta = DataLoader.getMetadata();
    const category = meta.categories.find(c => c.id === State.get('activeCategory'));
    const indicator = _getActiveIndicatorMeta(meta);
    const indicatorGroup = _getActiveIndicatorGroupMeta(meta);
    const indicatorLabel = indicator
        ? _indicatorDisplayLabel(category, indicatorGroup, indicator)
        : '';
    return {
        meta,
        category,
        catId: category?.id || State.get('activeCategory'),
        indicator,
        indicatorGroup,
        indicatorLabel,
        dataField: _getCurrentDataField(),
        view: State.get('activeView'),
        year: State.get('currentYear'),
        yearRange: State.get('yearRange'),
        geoLevel: State.get('geoLevel'),
        selected: State.get('selectedCountries') || [],
        items: _getSelectedItems(),
        item: State.get('cropItem'),
        itemCategory: State.get('cropCategory'),
    };
}

function _buildExportCSV(ctx = _getDownloadContext()) {
    if (ctx.view === 'bilateral') return _buildBilateralExportCSV(ctx);
    return _buildSeriesExportCSV(ctx);
}

function _buildSeriesExportCSV(ctx) {
    const entities = _seriesExportEntities(ctx);
    const cropItems = Array.isArray(ctx.items) && ctx.items.length > 0
        ? ctx.items
        : (ctx.item && ctx.item !== 'all' ? [ctx.item] : []);
    const rows = [[
        'category_id',
        'category_label',
        'indicator_id',
        'indicator_label',
        'data_field',
        'unit',
        'metric_requested',
        'metric_exported',
        'vista',
        'geo_level',
        'territorio_codigo',
        'territorio',
        'item',
        'anio',
        'valor',
        'fuente',
        'metodo',
        'dataset_fuente',
        'confianza',
        'estado_trazabilidad',
        'nota_trazabilidad',
        'metadatos_observacion_json',
        'procedencia',
        'marca_licencia',
    ]];

    const addSeriesRows = (entity, itemName = null) => {
        const data = itemName
            ? (DataLoader.getOriginalItemTimeSeries?.(entity.code, itemName, ctx.dataField, entity.geo)
                || DataLoader.getItemTimeSeries(entity.code, itemName, ctx.dataField, entity.geo))
            : _originalEntityTimeSeries(entity, ctx);
        const obsMeta = _observationMetaByYear(entity, ctx);
        const itemLabel = itemName
            || (ctx.itemCategory && ctx.itemCategory !== 'all' ? ctx.itemCategory : 'total');
        data.forEach(point => {
            if (!Number.isFinite(point.value)) return;
            const provenance = _rowProvenance(ctx, obsMeta.get(point.year));
            // procedencia por casilla y marca de licencia (Juan, LAT-PUB-02 A: b = se cita y no se redistribuye; c = sin decidir)
            const pv = entity.geo === 'subnational' ? null
                : provFila({ ent: entity.code, year: point.year, dataField: ctx.dataField, item: itemName });
            rows.push([
                ctx.catId,
                ctx.category?.label || ctx.catId,
                ctx.indicator?.id || '',
                ctx.indicatorLabel,
                ctx.dataField,
                _downloadUnitLabel(ctx),
                _axisModeLabel(State.get('axisMode')),
                'original_absolute_value',
                _viewLabel(ctx.view),
                entity.geo,
                entity.code,
                entity.name,
                itemLabel,
                point.year,
                point.value,
                provenance.source,
                provenance.method,
                provenance.sourceDataset,
                provenance.confidence,
                provenance.status,
                provenance.note,
                provenance.rawJson,
                pv?.texto || '',
                pv?.marca || '',
            ]);
        });
    };

    entities.forEach(entity => {
        if (cropItems.length > 0) cropItems.forEach(itemName => addSeriesRows(entity, itemName));
        else addSeriesRows(entity);
    });

    return {
        filename: _downloadBaseName(ctx) + '_data.csv',
        text: rows.map(row => row.map(_csvCell).join(',')).join('\n') + '\n',
    };
}

function _buildRankingExportCSV(ctx) {
    const ranking = DataLoader.getRanking(ctx.year, ctx.dataField, ctx.geoLevel);
    const rows = [['territorio', 'valor', 'indicador', 'anio', 'categoria', 'vista']];
    ranking.forEach(r => {
        rows.push([r.name, r.value ?? '', ctx.indicatorLabel, ctx.year, ctx.category.label, _viewLabel(ctx.view)]);
    });
    return {
        filename: _downloadBaseName(ctx) + '.csv',
        text: rows.map(row => row.map(_csvCell).join(',')).join('\n') + '\n',
    };
}

function _buildTrendExportCSV(ctx) {
    const entities = _trendExportEntities(ctx);
    const cropItems = Array.isArray(ctx.items) && ctx.items.length > 0
        ? ctx.items
        : (ctx.item && ctx.item !== 'all' ? [ctx.item] : []);
    const series = cropItems.length > 0
        ? entities.flatMap(entity => cropItems.map(itemName => ({
            ...entity,
            name: `${entity.name} - ${itemName}`,
            data: DataLoader.getItemTimeSeries(entity.code, itemName, ctx.dataField, entity.geo),
        })))
        : entities.map(entity => ({
            ...entity,
            data: DataLoader.getTimeSeries(entity.code, ctx.dataField, entity.geo),
        }));
    const yearSet = new Set();
    series.forEach(s => s.data.forEach(d => {
        if (!ctx.yearRange || (d.year >= ctx.yearRange[0] && d.year <= ctx.yearRange[1])) yearSet.add(d.year);
    }));
    const years = [...yearSet].sort((a, b) => a - b);
    const rows = [['anio', ...series.map(s => s.name)]];
    years.forEach(year => {
        rows.push([year, ...series.map(s => {
            const point = s.data.find(d => d.year === year);
            return point?.value ?? '';
        })]);
    });
    return {
        filename: _downloadBaseName(ctx) + '_serie.csv',
        text: rows.map(row => row.map(_csvCell).join(',')).join('\n') + '\n',
    };
}

function _buildBilateralExportCSV(ctx) {
    const { code, geo, element } = _getBilateralProductContext();
    const years = DataLoader.getBilateralYears();
    const cropItems = Array.isArray(ctx.items) && ctx.items.length > 0
        ? ctx.items
        : (ctx.item && ctx.item !== 'all' ? [ctx.item] : []);
    const cropItem = cropItems.length === 1 ? cropItems[0] : null;
    const partners = cropItem
        ? DataLoader.getBilateralItemPartners(code, element, cropItem, geo)
        : DataLoader.getBilateralPartners(code, element, geo);
    const provenance = _rowProvenance(ctx, null);
    const rows = [[
        'category_id',
        'category_label',
        'indicator_id',
        'indicator_label',
        'data_field',
        'unit',
        'metric_requested',
        'metric_exported',
        'vista',
        'entidad_codigo',
        'entidad',
        'geo_level',
        'socio',
        'flujo',
        'producto',
        'anio',
        'valor_toneladas',
        'fuente',
        'metodo',
        'dataset_fuente',
        'confianza',
        'estado_trazabilidad',
        'nota_trazabilidad',
        'metadatos_observacion_json',
    ]];
    Object.entries(partners || {}).forEach(([name, arr]) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((value, i) => {
            if (value == null || !Number.isFinite(value) || value <= 0) return;
            rows.push([
                ctx.catId,
                ctx.category?.label || ctx.catId,
                ctx.indicator?.id || '',
                ctx.indicatorLabel,
                ctx.dataField,
                'toneladas',
                _axisModeLabel(State.get('axisMode')),
                'original_absolute_value',
                _viewLabel(ctx.view),
                code,
                DataLoader.getCountryName(code),
                geo,
                name,
                element === 'export' ? 'exportaciones' : 'importaciones',
                cropItem || 'todos',
                years[i],
                value,
                provenance.source,
                provenance.method,
                provenance.sourceDataset,
                provenance.confidence,
                provenance.status,
                provenance.note,
                provenance.rawJson,
            ]);
        });
    });
    return {
        filename: _downloadBaseName(ctx) + '_data.csv',
        text: rows.map(row => row.map(_csvCell).join(',')).join('\n') + '\n',
    };
}

function _seriesExportEntities(ctx) {
    if (ctx.view === 'trend') return _trendExportEntities(ctx);

    const selected = Array.isArray(ctx.selected) ? ctx.selected : [];
    if (ctx.geoLevel === 'subnational') {
        const countries = selected.length > 0
            ? selected
            : (DataLoader.getSubnationalCountries?.(ctx.dataField) || []);
        return countries.flatMap(iso3 => (DataLoader.getAdmin1Names?.(iso3) || []).map(adminName => ({
            code: `${iso3}::${adminName}`,
            countryCode: iso3,
            adminName,
            geo: 'subnational',
            name: `${adminName}, ${DataLoader.getCountryName(iso3)}`,
        })));
    }

    if (selected.length > 0) {
        return selected.map(code => ({
            code,
            geo: REGIONS[code] || code === 'latin_america' ? 'region' : 'country',
            name: DataLoader.getCountryName(code),
        }));
    }

    if (ctx.geoLevel === 'region') {
        return Object.entries(REGIONS).map(([code, reg]) => ({
            code,
            geo: 'region',
            name: reg.label,
        }));
    }

    const countryCodes = DataLoader.getCountryCodes ? DataLoader.getCountryCodes() : Object.keys(COUNTRIES);
    return [
        { code: 'latin_america', geo: 'region', name: DataLoader.getCountryName('latin_america') },
        ...countryCodes.map(code => ({ code, geo: 'country', name: DataLoader.getCountryName(code) })),
    ];
}

function _trendExportEntities(ctx) {
    if (ctx.geoLevel === 'subnational' && ctx.selected.length > 0) {
        const iso3 = ctx.selected[0];
        return (DataLoader.getAdmin1Names?.(iso3) || []).map(adminName => ({
            code: `${iso3}::${adminName}`,
            countryCode: iso3,
            adminName,
            geo: 'subnational',
            name: `${adminName}, ${DataLoader.getCountryName(iso3)}`,
        }));
    }
    if (ctx.selected.length > 0) {
        return ctx.selected.map(code => ({
            code,
            geo: REGIONS[code] || code === 'latin_america' ? 'region' : 'country',
            name: DataLoader.getCountryName(code),
        }));
    }
    if (ctx.geoLevel === 'region') {
        return Object.keys(REGIONS).map(code => ({ code, geo: 'region', name: REGIONS[code].label }));
    }
    return [{ code: 'latin_america', geo: 'region', name: 'América Latina' }];
}

function _originalEntityTimeSeries(entity, ctx) {
    if (entity.geo === 'subnational') {
        return DataLoader.getOriginalSubnationalTimeSeries?.(entity.countryCode, entity.adminName, ctx.dataField)
            || DataLoader.getSubnationalTimeSeries?.(entity.countryCode, entity.adminName, ctx.dataField)
            || [];
    }
    return DataLoader.getOriginalTimeSeries?.(entity.code, ctx.dataField, entity.geo)
        || DataLoader.getTimeSeries(entity.code, ctx.dataField, entity.geo);
}

function _exportMetadataStrings(ctx) {
    const info = CATEGORY_SOURCE_INFO[ctx.catId] || {};
    const datasetMeta = DataLoader.getDatasetMetadata?.(ctx.catId);
    const detected = _metadataSourceLines(datasetMeta, ctx.indicator?.dataField).join(' | ');
    return {
        sources: [info.sources, detected].filter(Boolean).join(' | '),
        method: info.method || '',
        availability: info.availability || '',
    };
}

function _observationMetaByYear(entity, ctx) {
    const map = new Map();
    if (entity.geo === 'subnational') return map;
    const points = DataLoader.getObservationPoints?.(entity.code, ctx.dataField, entity.geo) || [];
    points.forEach(point => {
        const raw = { ...point };
        map.set(point.year, {
            source: point.source || point.source_label || point.reference || point.source_dataset || '',
            method: point.method || point.method_value || point.estimation_method || '',
            sourceDataset: point.source_dataset || point.dataset || '',
            confidence: point.confidence || '',
            rawJson: JSON.stringify(raw),
        });
    });
    return map;
}

function _rowProvenance(ctx, pointMeta = null) {
    if (pointMeta && (pointMeta.source || pointMeta.method || pointMeta.sourceDataset)) {
        return {
            source: pointMeta.source || '',
            method: pointMeta.method || '',
            sourceDataset: pointMeta.sourceDataset || '',
            confidence: pointMeta.confidence || '',
            status: 'observation_metadata_in_viewer_json',
            note: 'This row has observation-level source/method metadata in the viewer JSON.',
            rawJson: pointMeta.rawJson || '',
        };
    }

    const datasetMeta = DataLoader.getDatasetMetadata?.(ctx.catId);
    const sourceCounts = datasetMeta?.sources?.[ctx.dataField];
    if (sourceCounts && Object.keys(sourceCounts).length > 0) {
        return {
            source: Object.keys(sourceCounts).join(' | '),
            method: datasetMeta?.aggregation || '',
            sourceDataset: datasetMeta?.source_csv || '',
            confidence: '',
            status: 'dataset_metadata_only',
            note: 'The viewer JSON provides dataset-level provenance for this variable, not source/method per individual row.',
            rawJson: JSON.stringify({ sources: sourceCounts, source_csv: datasetMeta?.source_csv || null }),
        };
    }

    return {
        source: '',
        method: '',
        sourceDataset: '',
        confidence: '',
        status: 'not_available_in_viewer_json',
        note: 'Observation-level source/method is not present in the current browser JSON. Use the long research database or forthcoming Zenodo package for full row provenance.',
        rawJson: '',
    };
}

function _downloadUnitLabel(ctx) {
    // comercio directo con bases: la descarga dice en cual va (producto o equivalente primario)
    if (ctx.catId === 'trade' && ctx.indicator?.unit && !ctx.indicator.id?.startsWith('bilateral_') && DataLoader.getTradeBase()) {
        return ctx.indicator.unit + ' (' + DataLoader.getTradeBaseLabel() + ')';
    }
    if (ctx.indicator?.unit) return ctx.indicator.unit;
    const unit = State.get('activeUnit');
    return unit && unit !== 'default' ? unit : ctx.dataField;
}

function _axisModeLabel(mode) {
    if (mode === 'pct_territory') return '% del territorio';
    if (mode === 'pct_total') return '% de America Latina';
    if (mode === 'index') return 'Indice 100';
    return 'Valor absoluto';
}

async function _downloadDataPackage() {
    const ctx = _getDownloadContext();
    // la procedencia de cada territorio se pide antes de escribir el CSV (columnas procedencia y marca_licencia)
    if (ctx.view !== 'bilateral') {
        await Promise.all(_seriesExportEntities(ctx).filter(e => e.geo !== 'subnational')
            .map(e => DataLoader.loadProcedencia(ctx.catId, e.code)));
    }
    const csv = _buildExportCSV(ctx);
    const readme = _buildDownloadReadme(ctx, csv);
    const baseName = _downloadBaseName(ctx);
    const zip = _makeZip([
        { name: csv.filename, text: csv.text },
        { name: `${baseName}_README.txt`, text: readme },
    ]);
    _downloadBlob(`${baseName}.zip`, zip, 'application/zip');
}

function _exportCSV() {
    _downloadDataPackage();
}

function _buildDownloadReadme(ctx, csv) {
    const today = new Date().toISOString();
    const info = CATEGORY_SOURCE_INFO[ctx.catId] || {};
    const citation = DATASET_CITATIONS[ctx.catId] || DATASET_CITATIONS.default;
    const datasetMeta = DataLoader.getDatasetMetadata?.(ctx.catId);
    const sourceLines = _metadataSourceLines(datasetMeta, ctx.dataField);
    const nRows = Math.max(0, csv.text.trim().split('\n').length - 1);
    return [
        'README',
        '======',
        '',
        `File: ${csv.filename}`,
        `Created: ${today}`,
        `Viewer: Atlas Agrario de América Latina`,
        `Selection: ${ctx.category?.label || ctx.catId} / ${ctx.indicatorLabel}`,
        `View: ${_viewLabel(ctx.view)}`,
        `Geographic level: ${ctx.geoLevel}`,
        `Year range in viewer: ${Array.isArray(ctx.yearRange) ? ctx.yearRange.join('-') : 'not set'}`,
        `Rows: ${nRows}`,
        '',
        'Important',
        '---------',
        'The CSV exports original absolute values for the current selection. It does not export derived display metrics such as index=100 or percentages, even if those are active on screen.',
        'Row-level source and estimation metadata are included only when they exist in the current browser JSON. When they are not present, estado_trazabilidad says so explicitly instead of repeating a generic source as if it were row provenance.',
        '',
        'Suggested citation',
        '------------------',
        citation,
        '',
        'Sources and method summary',
        '--------------------------',
        info.sources || 'Source summary not yet documented in viewer metadata.',
        '',
        info.method || 'Method summary not yet documented in viewer metadata.',
        '',
        info.availability || 'Observation-level provenance availability is not fully documented for this module.',
        '',
        sourceLines.length ? 'Detected metadata:\n' + sourceLines.map(line => `- ${line}`).join('\n') : 'Detected metadata: none in the current browser JSON.',
        '',
        'Zenodo / data paper',
        '-------------------',
        'Zenodo record and data paper: forthcoming DOI.',
        '',
        'Columns',
        '-------',
        'category_id: internal module id.',
        'category_label: module name shown in the viewer.',
        'indicator_id: internal indicator id.',
        'indicator_label: indicator label shown in the viewer.',
        'data_field: variable name used in the JSON.',
        'unit: original measurement unit of value.',
        'metric_requested: metric active in the UI when the download was made.',
        'metric_exported: always original_absolute_value.',
        'vista: active view in the viewer.',
        'geo_level: country, region, subnational, or partner flow level.',
        'territorio_codigo / entidad_codigo: territory code.',
        'territorio / entidad: territory label.',
        'item / producto: selected crop, land-use class, livestock species, labour category, or total.',
        'socio: trade partner when exporting bilateral data.',
        'flujo: exportaciones/importaciones when exporting bilateral data.',
        'anio: calendar year.',
        'valor / valor_toneladas: numeric value in original units.',
        'fuente: row-level source when present; otherwise dataset-level source or blank.',
        'metodo: row-level estimation/observation method when present; otherwise dataset-level method or blank.',
        'dataset_fuente: source dataset or source file when available.',
        'confianza: confidence flag when available.',
        'estado_trazabilidad: whether provenance is row-level, dataset-level only, or absent from the viewer JSON.',
        'nota_trazabilidad: human-readable provenance note.',
        'metadatos_observacion_json: raw observation metadata when available.',
        'procedencia: source of each cell if observed, estimation method if estimated, or the share of each in totals and aggregates (data/procedencia of the viewer). A dagger (†) follows sources that are cited but not redistributed; a double dagger (‡), sources whose licence is not yet decided.',
        'marca_licencia: b = the cell includes figures exactly as printed by a source that is cited but not redistributed (rights of the publisher or author); c = by a source whose licence is not yet decided; blank = neither.',
        '',
        'Rights',
        '------',
        'Cells marked b or c are published as part of the database series with their citation; the printed source itself is not redistributed. Cite the original source together with the database.',
        '',
    ].join('\n');
}

function _sourceInfoHTML(ctx) {
    const info = CATEGORY_SOURCE_INFO[ctx.catId] || {};
    const datasetMeta = DataLoader.getDatasetMetadata?.(ctx.catId);
    const sources = _metadataSourceLines(datasetMeta, ctx.indicator?.dataField);
    return `
        <div class="download-summary">
          <div><b>${_html(ctx.category.label)}</b> - ${_html(ctx.indicatorLabel)}</div>
          <div>${_html(info.sources || 'Fuentes detalladas pendientes de documentar en metadata.')}</div>
        </div>
        <div class="download-section-title">Método</div>
        <p>${_html(info.method || 'Método pendiente de documentar para este módulo.')}</p>
        <div class="download-section-title">Disponibilidad en el visor</div>
        <p>${_html(info.availability || 'El visor exporta los valores agregados visibles; la trazabilidad fila-a-fila depende de la base larga original.')}</p>
        ${sources.length ? `<div class="download-section-title">Metadatos detectados</div><ul>${sources.map(line => `<li>${_html(line)}</li>`).join('')}</ul>` : ''}
    `;
}

function _sourceInfoText(ctx) {
    const info = CATEGORY_SOURCE_INFO[ctx.catId] || {};
    const datasetMeta = DataLoader.getDatasetMetadata?.(ctx.catId);
    const sources = _metadataSourceLines(datasetMeta, ctx.indicator?.dataField);
    return [
        `${ctx.category.label} - ${ctx.indicatorLabel}`,
        '',
        'Fuentes:',
        info.sources || 'Fuentes detalladas pendientes de documentar en metadata.',
        '',
        'Método:',
        info.method || 'Método pendiente de documentar para este módulo.',
        '',
        'Disponibilidad en el visor:',
        info.availability || 'El visor exporta los valores agregados visibles; la trazabilidad fila-a-fila depende de la base larga original.',
        '',
        sources.length ? 'Metadatos detectados:\n' + sources.map(line => `- ${line}`).join('\n') : 'Metadatos detectados: no hay source/method por indicador en el JSON actual.',
    ].join('\n');
}

function _metadataSourceLines(datasetMeta, dataField) {
    const lines = [];
    const sourceCounts = datasetMeta?.sources?.[dataField];
    if (sourceCounts) {
        Object.entries(sourceCounts).forEach(([source, count]) => {
            lines.push(`${source}: ${count} observaciones`);
        });
    }
    if (datasetMeta?.aggregation) lines.push(`Agregación: ${datasetMeta.aggregation}`);
    if (datasetMeta?.observations) lines.push(`Observaciones: ${datasetMeta.observations}`);
    return lines;
}

function _citationHTML(ctx) {
    return `
        <div class="download-summary">
          <div><b>Cita sugerida del visor</b></div>
          <div>Atlas Agrario de América Latina, módulo ${_html(ctx.category.label)}, indicador ${_html(ctx.indicatorLabel)}.</div>
        </div>
        <pre class="download-preview">${_html(_citationText(ctx))}</pre>
    `;
}

function _citationText(ctx) {
    const today = new Date().toISOString().slice(0, 10);
    return [
        `Atlas Agrario de América Latina. Módulo: ${ctx.category.label}. Indicador: ${ctx.indicatorLabel}. Consulta: ${today}.`,
        '',
        'Créditos y fuentes principales:',
        (CATEGORY_SOURCE_INFO[ctx.catId]?.sources || 'Fuentes detalladas pendientes de documentar.'),
        '',
        'Para módulos socioecon-micos, citar además las fuentes externas correspondientes: Frankema (2010), Deininger y Olinto (2000), SWIID/Solt y Albertus (2015), según el indicador usado.',
    ].join('\n');
}

function _downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    _downloadBlob(filename, blob);
}

function _downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function _makeZip(files) {
    const encoder = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    const now = _zipDateTime(new Date());

    files.forEach(file => {
        const name = encoder.encode(file.name);
        const data = encoder.encode('\ufeff' + file.text);
        const crc = _crc32(data);
        const local = _zipHeader(30, [
            [0x04034b50, 4], [20, 2], [0x0800, 2], [0, 2], [now.time, 2], [now.date, 2],
            [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2],
        ]);
        chunks.push(local, name, data);

        const centralHeader = _zipHeader(46, [
            [0x02014b50, 4], [20, 2], [20, 2], [0x0800, 2], [0, 2], [now.time, 2], [now.date, 2],
            [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2],
            [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4],
        ]);
        central.push(centralHeader, name);
        offset += local.length + name.length + data.length;
    });

    const centralOffset = offset;
    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const end = _zipHeader(22, [
        [0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2],
        [centralSize, 4], [centralOffset, 4], [0, 2],
    ]);
    return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}

function _zipHeader(size, fields) {
    const buffer = new ArrayBuffer(size);
    const view = new DataView(buffer);
    let at = 0;
    fields.forEach(([value, bytes]) => {
        if (bytes === 2) view.setUint16(at, value & 0xffff, true);
        else view.setUint32(at, value >>> 0, true);
        at += bytes;
    });
    return new Uint8Array(buffer);
}

function _zipDateTime(date) {
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const year = Math.max(1980, date.getFullYear());
    const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time, date: dosDate };
}

let _crcTable = null;
function _crc32(bytes) {
    if (!_crcTable) {
        _crcTable = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            _crcTable[n] = c >>> 0;
        }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = _crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function _downloadBaseName(ctx) {
    const range = Array.isArray(ctx.yearRange) ? `${ctx.yearRange[0]}_${ctx.yearRange[1]}` : 'serie';
    const bits = ['atlas_agrario', ctx.catId, ctx.indicator?.id || 'indicador', ctx.view, range];
    return bits.join('_').replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
}

function _csvCell(value) {
    const str = value == null ? '' : String(value);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function _html(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

function _viewLabel(viewId) {
    return VIEWS.find(v => v.id === viewId)?.label || viewId;
}

function _getActiveIndicatorMeta(meta) {
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return null;
    for (const group of (cat.indicatorGroups || [])) {
        for (const ind of group.indicators) {
            if (ind.id === State.get('activeIndicator')) return ind;
        }
    }
    return null;
}

function _getActiveIndicatorGroupMeta(meta) {
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return null;
    for (const group of (cat.indicatorGroups || [])) {
        if ((group.indicators || []).some(ind => ind.id === State.get('activeIndicator'))) return group;
    }
    return null;
}

/* -----------------------------------------------
   Fullscreen
   ----------------------------------------------- */
function _toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
}



