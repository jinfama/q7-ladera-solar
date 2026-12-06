/* ranking-view.js - Horizontal bar chart ranking countries OR items */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { SEQ_COLORS, CAT_COLORS, fmt, fmtUnit, shortItemLabel } from '../utils.js?v=20260908b';
import { showTooltip, hideTooltip } from '../components/tooltip.js?v=20260908b';
import { provHTML } from '../components/procedencia.js?v=20261201p';
import { t } from '../i18n.js';
import { htmlPicto } from '../pictos/latam.js';

let _container;

export function initRankingView() {
    _container = document.getElementById('ranking-container');
}

export function updateRankingView() {
    if (!_container || State.get('activeView') !== 'ranking') return;
    _container.innerHTML = '';

    const year = State.get('currentYear');
    const geoLevel = State.get('geoLevel');
    const dataField = _getDataField();
    const unit = _getUnit();
    const topN = State.get('rankingTopN');
    const selected = State.get('selectedCountries');
    const rankingMode = State.get('rankingMode') || 'byCountry';

    // Determine which ranking mode to use
    const catId = State.get('activeCategory');
    const hasItems = ['agriculture', 'trade', 'livestock', 'landuse', 'labor'].includes(catId);

    if (rankingMode === 'byProduct' && hasItems) {
        _renderItemRanking(year, dataField, unit, topN, geoLevel, selected);
    } else {
        _renderEntityRanking(year, dataField, unit, topN, geoLevel, selected);
    }
}

/** -- Mode 1: Rank entities (countries/regions/admin1) by a single indicator -- */
function _renderEntityRanking(year, dataField, unit, topN, geoLevel, selected) {
    let ranking;
    if (geoLevel === 'subnational') {
        const activeIso = selected.length > 0 ? selected[0] : null;
        ranking = DataLoader.getSubnationalRanking(year, dataField, activeIso);
    } else {
        ranking = DataLoader.getRanking(year, dataField, geoLevel);
    }

    if (ranking.length === 0) {
        _container.innerHTML = `<div style="padding:20px;color:#8a7a66">${t('Sin datos para este año')}</div>`;
        return;
    }

    const maxVal = ranking[0].value;
    const displayRanking = ranking.slice(0, topN);

    // Title
    const title = document.createElement('div');
    title.className = 'v5-chart-title';
    const levelLabel = geoLevel === 'subnational'
        ? (selected.length > 0 ? DataLoader.getCountryName(selected[0]) + ' - ' + t('subnacional') : t('Subnacional'))
        : '';
    title.textContent = `${_getActiveIndicatorLabel()}${_metricSuffix(false)} ${levelLabel ? '(' + levelLabel + ')' : ''} - ${year}`;
    _container.appendChild(title);

    displayRanking.forEach((entry, i) => {
        const row = document.createElement('div');
        row.className = 'ranking-bar-row';

        const pct = maxVal > 0 ? (entry.value / maxVal) * 100 : 0;
        const colorIdx = Math.min(Math.floor(pct / 12), SEQ_COLORS.length - 1);
        const color = SEQ_COLORS[Math.max(2, colorIdx)];
        const isSelected = selected.includes(entry.code) || (entry.iso3 && selected.includes(entry.iso3));

        row.innerHTML = `
            <span class="ranking-rank">${entry.rank}</span>
            <span class="ranking-name" style="${isSelected ? 'font-weight:700;color:#8c3a1d' : ''}">${entry.name}</span>
            <div class="ranking-bar-track">
                <div class="ranking-bar-fill" style="width:${pct}%;background:${color}"></div>
                <span class="ranking-bar-value">${fmtUnit(entry.value, unit)}</span>
            </div>
        `;

        if (geoLevel !== 'subnational') {
            row.style.cursor = 'pointer';
            row.addEventListener('click', () => State.toggleCountry(entry.code));
        }
        row.addEventListener('mousemove', event => {
            showTooltip(event, {
                title: `${shortItemLabel(entry.name)} · ${year}`,
                value: `<b>${fmtUnit(entry.value, unit)}</b>`,
                sub: _getActiveIndicatorLabel()
                    + (geoLevel !== 'subnational' ? provHTML({ ent: entry.code, year, dataField }) : '')
                    + _aggNote(entry.code, year, dataField, geoLevel),
            });
        });
        row.addEventListener('mouseleave', () => hideTooltip());

        _container.appendChild(row);
    });

    // Regla «0 o NA»: los paises sin dato ese año salen al final como «sin dato» (nunca 0) y no puntuan en el orden
    const gaps = geoLevel === 'country' ? DataLoader.getRankingGaps(year, dataField, geoLevel) : [];
    const room = Math.max(0, topN - displayRanking.length);
    gaps.slice(0, room).forEach(g => {
        const row = document.createElement('div');
        row.className = 'ranking-bar-row ranking-bar-row--nd';
        // casilla incluida en otra partida (1.12): se dice dónde está la cifra en vez de «sin dato»
        const ni = DataLoader.getNoDataInfo(g.code, year, dataField);
        const inc = ni?.incluido ? DataLoader.incluidoTexto(ni.incluido) : null;
        row.innerHTML = `
            <span class="ranking-rank">&ndash;</span>
            <span class="ranking-name">${g.name}</span>
            <div class="ranking-bar-track"><span class="ranking-bar-value">${inc ? inc.corto : t('sin dato')}</span></div>
        `;
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => State.toggleCountry(g.code));
        row.addEventListener('mousemove', event => {
            showTooltip(event, {
                title: `${shortItemLabel(g.name)} · ${year}`,
                value: `<b>${inc ? inc.valor : t('sin dato')}</b>`,
                sub: _getActiveIndicatorLabel() + (inc ? (inc.motivo ? `<br>${inc.motivo}` : '') : _noDataWhy(g.code, year, dataField)),
            });
        });
        row.addEventListener('mouseleave', () => hideTooltip());
        _container.appendChild(row);
    });
    // los que no caben: sin dato de verdad, o con la cifra dentro de otra partida (1.12), cada uno con su frase
    const fuera = gaps.slice(room);
    const nInc = fuera.filter(g => DataLoader.getNoDataInfo(g.code, year, dataField)?.incluido).length;
    const resto = fuera.length - nInc;
    const frases = [];
    if (resto > 0) frases.push(t(resto === 1 ? '{n} país más sin dato este año' : '{n} países más sin dato este año', { n: resto }));
    if (nInc > 0) frases.push(t(nInc === 1 ? '{n} país más con la cifra dentro de otra partida' : '{n} países más con la cifra dentro de otra partida', { n: nInc }));
    if (frases.length) {
        const note = document.createElement('div');
        note.className = 'ranking-note';
        note.textContent = frases.join(' · ');
        _container.appendChild(note);
    }
}

/* Regla «0 o NA»: un agregado dice cuantos paises suma ese año si son menos de todos */
function _aggNote(code, year, dataField, geoLevel) {
    const cnt = DataLoader.getAggregateCount(code, year, dataField, geoLevel);
    return cnt ? `<br><span class="tt-calidad">${t('suma de {n} de {N} países con dato', cnt)}</span>` : '';
}

/* Por que no hay dato: primer año con fuente del flujo que falta */
function _noDataWhy(code, year, dataField) {
    const info = DataLoader.getNoDataInfo(code, year, dataField);
    if (!info) return '';
    let out = '';
    if (dataField === 'balance' && info.known != null) out += `<br>${t('Exportaciones conocidas: {x} t', { x: fmt(info.known) })}`;
    if (info.flow) {
        out += '<br>' + (info.flow === 'import'
            ? (info.from != null ? t('importaciones con fuente desde {anio}', { anio: info.from }) : t('sin importaciones con fuente'))
            : (info.from != null ? t('exportaciones con fuente desde {anio}', { anio: info.from }) : t('sin exportaciones con fuente')));
    }
    return out;
}

/** -- Mode 2: Rank items (products/species) within selected entities -- */
function _renderItemRanking(year, dataField, unit, topN, geoLevel, selected) {
    // If no selection, show for entire LATAM region
    const effectiveCodes = selected.length > 0 ? selected : ['latin_america'];
    const effectiveGeo = selected.length > 0 ? geoLevel : 'region';

    // If multiple countries selected, show side-by-side per country
    effectiveCodes.forEach((code, cIdx) => {
        // Con «% del territorio» o «% de AL» se divide cada producto por su total del mismo año (antes se pintaba
        // la cifra absoluta con «%» detras: «44450000.0%»).
        const { entries: ranking, missing } = DataLoader.getItemRankingInMode(code, year, dataField, effectiveGeo === 'region' ? 'region' : 'country');

        if (ranking.length === 0) return;

        const displayRanking = ranking.slice(0, topN);
        const maxVal = displayRanking[0]?.value || 1;

        // Title per entity
        const title = document.createElement('div');
        title.style.cssText = 'font-size:12px;font-weight:600;color:#6b5b49;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px';
        if (effectiveCodes.length > 1 && cIdx > 0) title.style.marginTop = '16px';
        const entityName = DataLoader.getCountryName(code);
        title.textContent = `${entityName} - ${_getActiveIndicatorLabel()}${_metricSuffix(true)} - ${year}`;
        _container.appendChild(title);
        const cnt = effectiveGeo === 'region' ? DataLoader.getAggregateCount(code, year, dataField, 'region') : null;
        if (cnt) {
            const aggNote = document.createElement('div');
            aggNote.className = 'ranking-note';
            aggNote.style.margin = '-4px 0 8px';
            aggNote.textContent = t('suma de {n} de {N} países con dato', cnt);
            _container.appendChild(aggNote);
        }

        displayRanking.forEach((entry, i) => {
            const row = document.createElement('div');
            row.className = 'ranking-bar-row';

            const pct = maxVal > 0 ? (entry.value / maxVal) * 100 : 0;
            const color = CAT_COLORS[i % CAT_COLORS.length];

            row.innerHTML = `
                <span class="ranking-rank">${entry.rank}</span>
                <span class="ranking-name">${htmlPicto(entry.name, { tam: 20 })}${shortItemLabel(entry.name)}</span>
                <div class="ranking-bar-track">
                    <div class="ranking-bar-fill" style="width:${pct}%;background:${color}"></div>
                    <span class="ranking-bar-value">${fmtUnit(entry.value, unit)}</span>
                </div>
            `;
            row.addEventListener('mousemove', event => {
                const rawUnit = _getUnit(true);
                showTooltip(event, {
                    title: `${shortItemLabel(entry.name)} · ${year}`,
                    value: `<b>${fmtUnit(entry.value, unit)}</b>`,
                    sub: (entry.total != null
                        ? `${DataLoader.getCountryName(code)} · ${t('{a} de {b}{m} · cálculo del visor: parte / total del mismo año', { a: fmtUnit(entry.raw, rawUnit), b: fmtUnit(entry.total, rawUnit), m: _metricSuffix(true) })}`
                        : DataLoader.getCountryName(code))
                        + provHTML({ ent: code, item: entry.name, year, dataField }),
                });
            });
            row.addEventListener('mouseleave', () => hideTooltip());

            _container.appendChild(row);
        });
        if (missing > 0) {
            const note = document.createElement('div');
            note.className = 'ranking-note';
            note.textContent = missing > 1
                ? t('{n} productos sin total de América Latina en la base: quedan fuera del porcentaje (hueco, no cero).', { n: missing })
                : t('{n} producto sin total de América Latina en la base: quedan fuera del porcentaje (hueco, no cero).', { n: missing });
            _container.appendChild(note);
        }
    });

    if (_container.children.length === 0) {
        _container.innerHTML = `<div style="padding:20px;color:#8a7a66">${t('Sin datos de productos para esta selección')}</div>`;
    }
}

function _getDataField() {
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

/* Rotulo de la metrica para el titulo: el porcentaje es una division del visor y se dice. */
function _metricSuffix(byProduct) {
    const mode = State.get('axisMode') || 'absolute';
    const sub = State.get('geoLevel') === 'subnational';
    if (mode === 'pct_territory') return byProduct ? t(' (% del total del territorio)') : t(' (% del territorio)');
    if (mode === 'pct_total') {
        if (sub) return t(' (% del país)');
        return byProduct ? t(' (% del producto en América Latina)') : t(' (% de América Latina)');
    }
    return '';
}

function _getUnit(raw = false) {
    const mode = State.get('axisMode');
    if (!raw && mode === 'index') return 'index100';
    if (!raw && (mode === 'pct_total' || mode === 'pct_territory')) return '%';

    const activeUnit = State.get('activeUnit');
    const meta = DataLoader.getMetadata();
    const cat = meta.categories.find(c => c.id === State.get('activeCategory'));
    if (!cat) return '';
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
    return '';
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





