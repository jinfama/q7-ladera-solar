/* table-view.js - Sortable data table */

import State from '../state.js?v=20260908b';
import DataLoader from '../data-loader.js?v=20260908b';
import { fmt, fmtUnit } from '../utils.js?v=20260908b';
import { provHTML, provAplica } from '../components/procedencia.js?v=20261201p';
import { t } from '../i18n.js';

/* Las unidades de metadata.json vienen en español: se traducen donde se pintan */
const _UNIDADES_ES = new Set(['toneladas', 'hectáreas', 'cabezas']);
const uShow = u => (_UNIDADES_ES.has(u) ? t(u) : u);

let _container;
let _sortCol = 'value';
let _sortAsc = false;

export function initTableView() {
    _container = document.getElementById('table-container');
}

export function updateTableView() {
    if (!_container || State.get('activeView') !== 'table') return;
    _container.innerHTML = '';

    const year = State.get('currentYear');
    const geoLevel = State.get('geoLevel');
    const dataField = _getDataField();
    const unit = _getUnit();
    const indicatorLabel = _getActiveIndicatorLabel();

    let ranking;
    const selected = State.get('selectedCountries');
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
    // Regla «0 o NA»: los paises sin dato ese año salen al final con «sin dato» (nunca 0), sea cual sea el orden
    const gaps = geoLevel === 'country' ? DataLoader.getRankingGaps(year, dataField, geoLevel) : [];

    // Sort
    const sorted = [...ranking].sort((a, b) => {
        let cmp;
        if (_sortCol === 'name') cmp = a.name.localeCompare(b.name);
        else if (_sortCol === 'rank') cmp = a.rank - b.rank;
        else cmp = (a.value || 0) - (b.value || 0);
        return _sortAsc ? cmp : -cmp;
    });

    const table = document.createElement('table');
    table.className = 'data-table';

    // Header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    const nameLabel = geoLevel === 'subnational' ? t('Provincia / Estado')
        : geoLevel === 'region' ? t('Región') : t('País');
    const columns = [
        { id: 'rank', label: '#' },
        { id: 'name', label: nameLabel },
        { id: 'value', label: `${indicatorLabel} (${uShow(unit)})` },
    ];
    // Procedencia de cada casilla (fuente o metodo; reparto en totales y agregados), solo donde la base la da
    const conProv = geoLevel !== 'subnational' && provAplica(dataField);
    if (conProv) columns.push({ id: 'prov', label: t('Procedencia (fuente o método)'), sortable: false });

    columns.forEach(col => {
        const th = document.createElement('th');
        th.textContent = col.label;
        if (col.sortable === false) {
            th.title = t('De qué fuente sale la cifra o con qué método la estimó la base. En totales y agregados, reparto del volumen sumando las casillas; el visor no estima.');
            headerRow.appendChild(th);
            return;
        }
        th.style.cursor = 'pointer';
        if (_sortCol === col.id) {
            th.textContent += _sortAsc ? ' ▲' : ' ▼';
        }
        th.addEventListener('click', () => {
            if (_sortCol === col.id) _sortAsc = !_sortAsc;
            else { _sortCol = col.id; _sortAsc = col.id === 'name'; }
            updateTableView();
        });
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');

    sorted.forEach(entry => {
        const tr = document.createElement('tr');
        const isSelected = selected.includes(entry.code);
        if (isSelected) tr.style.fontWeight = '600';

        tr.innerHTML = `
            <td style="width:40px;text-align:right;color:#8a7a66">${entry.rank}</td>
            <td style="${isSelected ? 'color:#C4913E' : ''}">${entry.name}</td>
            <td style="text-align:right">${fmtUnit(entry.value, unit)}</td>
            ${conProv ? `<td class="td-prov">${provHTML({ ent: entry.code, year, dataField }, { short: true })}</td>` : ''}
        `;

        tr.style.cursor = 'pointer';
        tr.addEventListener('click', () => State.toggleCountry(entry.code));
        tbody.appendChild(tr);
    });

    gaps.forEach(g => {
        const tr = document.createElement('tr');
        tr.className = 'tr-nd';
        const info = DataLoader.getNoDataInfo(g.code, year, dataField);
        const inc = info?.incluido ? DataLoader.incluidoTexto(info.incluido) : null;
        const why = inc ? `${inc.valor}${inc.motivo ? ': ' + inc.motivo : ''}` : info?.flow
            ? (info.flow === 'import'
                ? (info.from != null ? t('importaciones con fuente desde {anio}', { anio: info.from }) : t('sin importaciones con fuente'))
                : (info.from != null ? t('exportaciones con fuente desde {anio}', { anio: info.from }) : t('sin exportaciones con fuente')))
            : '';
        const known = dataField === 'balance' && info?.known != null ? `${t('Exportaciones conocidas: {x} t', { x: fmt(info.known) })}. ` : '';
        tr.innerHTML = `
            <td style="width:40px;text-align:right;color:#8a7a66">&ndash;</td>
            <td>${g.name}</td>
            <td style="text-align:right;color:#8a7a66" title="${known}${why}">${inc ? inc.corto : t('sin dato')}${!conProv && (known || why) ? `<br><small>${known}${why}</small>` : ''}</td>
            ${conProv ? `<td class="td-prov" style="color:#8a7a66">${known}${why}</td>` : ''}
        `;
        tr.style.cursor = 'pointer';
        tr.addEventListener('click', () => State.toggleCountry(g.code));
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    _container.appendChild(table);
    if (geoLevel === 'region') {
        // un agregado dice cuantos paises suma ese año si son menos de todos
        const notas = sorted.map(e => ({ e, c: DataLoader.getAggregateCount(e.code, year, dataField, 'region') })).filter(x => x.c)
            .map(x => `${x.e.name}: ${t('suma de {n} de {N} países con dato', x.c)}`);
        if (notas.length) {
            const p = document.createElement('p');
            p.className = 'ranking-note';
            p.textContent = notas.join(' · ');
            _container.appendChild(p);
        }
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

function _getUnit() {
    const mode = State.get('axisMode');
    if (mode === 'index') return 'index100';
    if (mode === 'pct_total' || mode === 'pct_territory') return '%';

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





