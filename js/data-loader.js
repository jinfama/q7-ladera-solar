/* data-loader.js - CSV-first data loader with JSON fallback */

import State from './state.js?v=20260908b';
import { COUNTRIES, REGIONS, shortItemLabel } from './utils.js?v=20260908b';
import { t, EN } from './i18n.js';

const DataLoader = (() => {
    const DATA_VERSION = '20261201a';
    let _metadata = null;
    let _geo = null;
    let _topo = null;
    let _dataStore = {};
    let _loadPromises = {};

    let _subData = null;
    let _subTopo = null;
    let _subGeo = null;
    let _subLoadPromise = null;

    let _bilateralData = null;
    let _bilateralPromise = null;

    const YEAR_MIN = 1840;
    const YEAR_MAX = 2024;
    const CSV_BASES = ['output/data', '../output/data', '/output/data'];

    function _withVersion(url) {
        return url.includes('?') ? `${url}&v=${DATA_VERSION}` : `${url}?v=${DATA_VERSION}`;
    }

    async function init() {
        const [metaResp] = await Promise.all([
            fetch(_withVersion('data/metadata.json')).then(r => r.json()),
            _loadTopo(),
        ]);
        _metadata = EN ? _traduceMetadata(metaResp) : metaResp;
        await loadCategory('agriculture');
    }

    /* Inglés: los rótulos de metadata.json se traducen UNA vez al cargar, conservando ids y demás campos.
       `avisos` y `fuente` vienen de la base y no se tocan. Ningún código compara estos rótulos como cadenas
       (solo group.label contra indicator.label, y los dos pasan por la misma tabla). */
    function _traduceMetadata(m) {
        const T = o => { if (o && typeof o.label === 'string') o.label = t(o.label); };
        for (const c of (m.categories || [])) {
            T(c);
            if (typeof c.sidebarLabel === 'string') c.sidebarLabel = t(c.sidebarLabel);
            Object.values(c.unitMap || {}).forEach(T);
            (c.unitOptions || []).forEach(T);
            (c.bases || []).forEach(T);
            for (const g of (c.indicatorGroups || [])) {
                T(g);
                (g.indicators || []).forEach(T);
            }
        }
        for (const r of (m.regions || [])) {
            if (REGIONS[r.id]?.label) r.label = REGIONS[r.id].label;
            else T(r);
        }
        (m.geoLevels || []).forEach(T);
        return m;
    }

    /* Inglés: nombres de países, regiones y «América Latina» de los datos cargados (COUNTRIES y REGIONS de
       utils.js ya están en inglés). En español no hace nada. */
    function _nombresIdioma(data) {
        if (!EN || !data) return data;
        for (const [iso, e] of Object.entries(data.countries || {})) {
            if (e && COUNTRIES[iso]?.name) e.name = COUNTRIES[iso].name;
        }
        for (const [id, e] of Object.entries(data.regions || {})) {
            if (!e) continue;
            const nm = id === 'latin_america' ? t('América Latina') : REGIONS[id]?.label;
            if (!nm) continue;
            const tieneN = 'name' in e, tieneL = 'label' in e;
            if (tieneN || !tieneL) e.name = nm;
            if (tieneL) e.label = nm;
        }
        return data;
    }

    async function _loadTopo() {
        try {
            const resp = await fetch(_withVersion('data/latam.topo.json'));
            if (resp.ok) {
                _topo = await resp.json();
                _geo = topojson.feature(_topo, _topo.objects.countries);
                return;
            }
        } catch (e) { }

        const resp = await fetch(_withVersion('data/latam.geojson'));
        _geo = await resp.json();
    }

    async function _loadCsvTextFromCandidates(fileNames) {
        const names = Array.isArray(fileNames) ? fileNames : [fileNames];
        for (const base of CSV_BASES) {
            for (const name of names) {
                try {
                    const path = `${base}/${name}`;
                    const resp = await fetch(_withVersion(path));
                    if (resp.ok) {
                        return await resp.text();
                    }
                } catch (e) { }
            }
        }
        return null;
    }

    function _num(value) {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    function _initYearBucket(obj, year) {
        if (!obj[year]) {
            obj[year] = {
                production: 0,
                area: 0,
                value_GJ: 0,
                yield_sum: 0,
                yield_n: 0,
                yield_kcal_ha_sum: 0,
                yield_kcal_ha_n: 0,
                workers: 0,
                hours: 0,
                totalWorkers: 0,
                arable_land: 0,
                permanent_crops: 0,
                agricultural_land: 0,
                forest_land: 0,
            };
        }
        return obj[year];
    }

    function _finalizeSeries(years, byYear, fields) {
        const out = {};
        fields.forEach(f => {
            out[f] = years.map(y => {
                const v = byYear[y]?.[f];
                return Number.isFinite(v) ? v : null;
            });
        });
        return out;
    }

    function _regionLabel(id) {
        return REGIONS[id]?.label || id;
    }

    function _buildTopItemsFromCountryItemMap(years, countryItemMap) {
        const topItemsByCountry = {};
        Object.entries(countryItemMap).forEach(([iso3, itemObj]) => {
            const itemRows = Object.entries(itemObj).map(([itemName, byYear]) => {
                const production = years.map(y => byYear[y]?.production ?? null);
                const area = years.map(y => byYear[y]?.area ?? null);
                const value_GJ = years.map(y => byYear[y]?.value_GJ ?? null);
                const yieldArr = years.map((y, idx) => {
                    const p = production[idx];
                    const a = area[idx];
                    if (p != null && a != null && a > 0) return p / a;
                    const avg = byYear[y]?.yield_n > 0 ? byYear[y].yield_sum / byYear[y].yield_n : null;
                    return avg;
                });
                return { name: itemName, production, area, value_GJ, yield: yieldArr };
            });

            itemRows.sort((a, b) => {
                const av = a.production[a.production.length - 1] ?? 0;
                const bv = b.production[b.production.length - 1] ?? 0;
                return bv - av;
            });

            topItemsByCountry[iso3] = itemRows.slice(0, 40);
        });
        return topItemsByCountry;
    }

    async function _buildAgricultureFromCsv() {
        const text = await _loadCsvTextFromCandidates('crop_panel_energy.csv');
        if (!text) return null;

        const rows = d3.csvParse(text);
        const yearsSet = new Set();
        const categoriesSet = new Set();

        const byCountry = {};
        const byRegion = {};
        const byCountryItem = {};

        rows.forEach(row => {
            const iso3 = (row.iso3 || '').trim();
            const year = _num(row.year);
            if (!iso3 || year == null) return;

            yearsSet.add(year);
            if (row.category_fao) categoriesSet.add(row.category_fao);

            const regionId = (row.region_latam || COUNTRIES[iso3]?.region || 'latin_america').trim();
            const production = _num(row.production) ?? 0;
            const area = _num(row.area) ?? 0;
            const productionKcal = _num(row.production_kcal) ?? 0;
            const yieldVal = _num(row.yield);
            const yieldKcalHa = _num(row.yield_kcal_ha);

            byCountry[iso3] = byCountry[iso3] || {};
            const cBucket = _initYearBucket(byCountry[iso3], year);
            cBucket.production += production;
            cBucket.area += area;
            cBucket.value_GJ += productionKcal;
            if (yieldVal != null) {
                cBucket.yield_sum += yieldVal;
                cBucket.yield_n += 1;
            }
            if (yieldKcalHa != null) {
                cBucket.yield_kcal_ha_sum += yieldKcalHa;
                cBucket.yield_kcal_ha_n += 1;
            }

            byRegion[regionId] = byRegion[regionId] || {};
            const rBucket = _initYearBucket(byRegion[regionId], year);
            rBucket.production += production;
            rBucket.area += area;
            rBucket.value_GJ += productionKcal;
            if (yieldVal != null) {
                rBucket.yield_sum += yieldVal;
                rBucket.yield_n += 1;
            }
            if (yieldKcalHa != null) {
                rBucket.yield_kcal_ha_sum += yieldKcalHa;
                rBucket.yield_kcal_ha_n += 1;
            }

            const itemName = (row.item || '').trim();
            if (itemName) {
                byCountryItem[iso3] = byCountryItem[iso3] || {};
                byCountryItem[iso3][itemName] = byCountryItem[iso3][itemName] || {};
                const iBucket = _initYearBucket(byCountryItem[iso3][itemName], year);
                iBucket.production += production;
                iBucket.area += area;
                iBucket.value_GJ += productionKcal;
                if (yieldVal != null) {
                    iBucket.yield_sum += yieldVal;
                    iBucket.yield_n += 1;
                }
            }
        });

        const years = Array.from(yearsSet).sort((a, b) => a - b);
        if (years.length === 0) return null;

        const countries = {};
        Object.entries(byCountry).forEach(([iso3, yearMap]) => {
            const production = years.map(y => yearMap[y]?.production ?? null);
            const area = years.map(y => yearMap[y]?.area ?? null);
            const value_GJ = years.map(y => yearMap[y]?.value_GJ ?? null);
            const yieldArr = years.map((y, idx) => {
                const p = production[idx];
                const a = area[idx];
                if (p != null && a != null && a > 0) return p / a;
                const b = yearMap[y];
                if (b?.yield_n > 0) return b.yield_sum / b.yield_n;
                return null;
            });

            countries[iso3] = {
                name: COUNTRIES[iso3]?.name || iso3,
                region: COUNTRIES[iso3]?.region || 'latin_america',
                totals: {
                    production,
                    area,
                    value_GJ,
                    yield: yieldArr,
                },
            };
        });

        const regions = {};
        Object.entries(byRegion).forEach(([rid, yearMap]) => {
            const production = years.map(y => yearMap[y]?.production ?? null);
            const area = years.map(y => yearMap[y]?.area ?? null);
            const value_GJ = years.map(y => yearMap[y]?.value_GJ ?? null);
            const yieldArr = years.map((y, idx) => {
                const p = production[idx];
                const a = area[idx];
                if (p != null && a != null && a > 0) return p / a;
                const b = yearMap[y];
                if (b?.yield_n > 0) return b.yield_sum / b.yield_n;
                return null;
            });

            regions[rid] = {
                name: _regionLabel(rid),
                label: _regionLabel(rid),
                totals: {
                    production,
                    area,
                    value_GJ,
                    yield: yieldArr,
                },
            };
        });

        if (!regions.latin_america) {
            const latamByYear = {};
            Object.values(byCountry).forEach(yearMap => {
                Object.entries(yearMap).forEach(([year, vals]) => {
                    const b = _initYearBucket(latamByYear, year);
                    b.production += vals.production;
                    b.area += vals.area;
                    b.value_GJ += vals.value_GJ;
                    b.yield_sum += vals.yield_sum;
                    b.yield_n += vals.yield_n;
                });
            });

            const production = years.map(y => latamByYear[y]?.production ?? null);
            const area = years.map(y => latamByYear[y]?.area ?? null);
            const value_GJ = years.map(y => latamByYear[y]?.value_GJ ?? null);
            const yieldArr = years.map((y, idx) => {
                const p = production[idx];
                const a = area[idx];
                if (p != null && a != null && a > 0) return p / a;
                const b = latamByYear[y];
                if (b?.yield_n > 0) return b.yield_sum / b.yield_n;
                return null;
            });

            regions.latin_america = {
                name: t('América Latina'),
                label: t('América Latina'),
                totals: { production, area, value_GJ, yield: yieldArr },
            };
        }

        const topItemsByCountry = _buildTopItemsFromCountryItemMap(years, byCountryItem);
        Object.entries(countries).forEach(([iso3, c]) => {
            c.topItems = topItemsByCountry[iso3] || [];
        });
        regions.latin_america.topItems = Object.values(topItemsByCountry).flat().slice(0, 40);

        return {
            years,
            countries,
            regions,
            categories: Array.from(categoriesSet).sort(),
        };
    }

    async function _buildLandUseFromCsv() {
        const text = await _loadCsvTextFromCandidates('land_use_national.csv');
        if (!text) return null;

        const rows = d3.csvParse(text);
        const yearsSet = new Set();
        const byCountry = {};
        const byRegion = {};

        rows.forEach(row => {
            const iso3 = (row.iso3 || '').trim();
            const year = _num(row.year);
            if (!iso3 || year == null) return;

            yearsSet.add(year);
            const regionId = COUNTRIES[iso3]?.region || 'latin_america';

            const arable = _num(row.cropland_annual) ?? 0;
            const permanent = _num(row.cropland_permanent) ?? 0;
            const cropland = _num(row.cropland) ?? 0;
            const pasture = _num(row.pasture) ?? 0;
            const forest = _num(row.forest) ?? 0;

            const agricultural = cropland + pasture;

            byCountry[iso3] = byCountry[iso3] || {};
            const c = _initYearBucket(byCountry[iso3], year);
            c.arable_land += arable;
            c.permanent_crops += permanent;
            c.agricultural_land += agricultural;
            c.forest_land += forest;

            byRegion[regionId] = byRegion[regionId] || {};
            const r = _initYearBucket(byRegion[regionId], year);
            r.arable_land += arable;
            r.permanent_crops += permanent;
            r.agricultural_land += agricultural;
            r.forest_land += forest;
        });

        const years = Array.from(yearsSet).sort((a, b) => a - b);
        if (years.length === 0) return null;

        const fields = ['agricultural_land', 'arable_land', 'permanent_crops', 'forest_land'];
        const countries = {};
        Object.entries(byCountry).forEach(([iso3, yearMap]) => {
            countries[iso3] = {
                name: COUNTRIES[iso3]?.name || iso3,
                region: COUNTRIES[iso3]?.region || 'latin_america',
                totals: _finalizeSeries(years, yearMap, fields),
            };
        });

        const regions = {};
        Object.entries(byRegion).forEach(([rid, yearMap]) => {
            regions[rid] = {
                name: _regionLabel(rid),
                label: _regionLabel(rid),
                totals: _finalizeSeries(years, yearMap, fields),
            };
        });

        if (!regions.latin_america) {
            const latamByYear = {};
            Object.values(byCountry).forEach(yearMap => {
                Object.entries(yearMap).forEach(([year, vals]) => {
                    const b = _initYearBucket(latamByYear, year);
                    b.arable_land += vals.arable_land;
                    b.permanent_crops += vals.permanent_crops;
                    b.agricultural_land += vals.agricultural_land;
                    b.forest_land += vals.forest_land;
                });
            });
            regions.latin_america = {
                name: t('América Latina'),
                label: t('América Latina'),
                totals: _finalizeSeries(years, latamByYear, fields),
            };
        }

        return { years, countries, regions, categories: [] };
    }

    function _pickCol(headers, candidates) {
        return candidates.find(c => headers.includes(c)) || null;
    }

    async function _buildLaborFromCsv() {
        const text = await _loadCsvTextFromCandidates([
            'employment_panel.csv',
            'labor_panel.csv',
            'employment_national.csv',
            'agricultural_employment.csv',
        ]);
        if (!text) return null;

        const rows = d3.csvParse(text);
        if (!rows.length) return null;

        const headers = Object.keys(rows[0]);
        const workersCol = _pickCol(headers, ['workers_agri', 'agri_workers', 'workers_agriculture', 'agricultural_workers', 'workers']);
        const hoursCol = _pickCol(headers, ['hours_agri', 'agricultural_hours', 'hours']);
        const totalCol = _pickCol(headers, ['workers_total', 'total_workers', 'employment_total', 'workers_economy_total', 'total_employment']);
        const shareCol = _pickCol(headers, ['share_economy', 'share_total_economy', 'share']);

        if (!workersCol) return null;

        const yearsSet = new Set();
        const byCountry = {};
        const byRegion = {};

        rows.forEach(row => {
            const iso3 = (row.iso3 || '').trim();
            const year = _num(row.year);
            if (!iso3 || year == null) return;
            yearsSet.add(year);

            const regionId = COUNTRIES[iso3]?.region || 'latin_america';
            const workers = _num(row[workersCol]) ?? 0;
            const hours = hoursCol ? (_num(row[hoursCol]) ?? 0) : 0;
            const totalWorkers = totalCol ? (_num(row[totalCol]) ?? 0) : 0;
            const shareRaw = shareCol ? _num(row[shareCol]) : null;

            byCountry[iso3] = byCountry[iso3] || {};
            const c = _initYearBucket(byCountry[iso3], year);
            c.workers += workers;
            c.hours += hours;
            c.totalWorkers += totalWorkers;
            if (shareRaw != null && totalWorkers === 0) {
                c.share_economy = shareRaw;
            }

            byRegion[regionId] = byRegion[regionId] || {};
            const r = _initYearBucket(byRegion[regionId], year);
            r.workers += workers;
            r.hours += hours;
            r.totalWorkers += totalWorkers;
        });

        const years = Array.from(yearsSet).sort((a, b) => a - b);
        if (!years.length) return null;

        const countries = {};
        Object.entries(byCountry).forEach(([iso3, yearMap]) => {
            const workers = years.map(y => yearMap[y]?.workers ?? null);
            const hours = years.map(y => yearMap[y]?.hours ?? null);
            const share_economy = years.map(y => {
                const b = yearMap[y];
                if (!b) return null;
                if (b.totalWorkers > 0) return (b.workers / b.totalWorkers) * 100;
                return Number.isFinite(b.share_economy) ? b.share_economy : null;
            });
            countries[iso3] = {
                name: COUNTRIES[iso3]?.name || iso3,
                region: COUNTRIES[iso3]?.region || 'latin_america',
                totals: {
                    workers,
                    hours,
                    share_economy,
                    share: share_economy,
                },
            };
        });

        const regions = {};
        Object.entries(byRegion).forEach(([rid, yearMap]) => {
            const workers = years.map(y => yearMap[y]?.workers ?? null);
            const hours = years.map(y => yearMap[y]?.hours ?? null);
            const share_economy = years.map(y => {
                const b = yearMap[y];
                if (!b) return null;
                if (b.totalWorkers > 0) return (b.workers / b.totalWorkers) * 100;
                return null;
            });
            regions[rid] = {
                name: _regionLabel(rid),
                label: _regionLabel(rid),
                totals: {
                    workers,
                    hours,
                    share_economy,
                    share: share_economy,
                },
            };
        });

        return { years, countries, regions, categories: [] };
    }

    async function _tryLoadCategoryFromCsv(categoryId) {
        return null; // CSV loading disabled to prevent 404s. Using JSONs instead.
    }

    async function loadCategory(categoryId) {
        // If data is already in the store, return immediately
        if (_dataStore[categoryId]) return _dataStore[categoryId];

        // If a load is in progress, wait for it
        if (_loadPromises[categoryId]) return _loadPromises[categoryId];

        _loadPromises[categoryId] = (async () => {
            const csvData = await _tryLoadCategoryFromCsv(categoryId);
            if (csvData) {
                _nombresIdioma(csvData);
                _dataStore[categoryId] = csvData;
                return csvData;
            }

            const cat = _metadata.categories.find(c => c.id === categoryId);
            if (!cat || !cat.dataFiles) {
                console.warn(`Category ${categoryId} not found or has no data files`);
                return null;
            }

            try {
                const resp = await fetch(_withVersion(cat.dataFiles.annual));
                if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${cat.dataFiles.annual}`);
                const data = _nombresIdioma(await resp.json());
                _dataStore[categoryId] = data;

                // Compute yield_GJ (GJ/ha) for agriculture from value_GJ / area
                if (categoryId === 'agriculture') {
                    _computeYieldGJ(data);
                }

                // bilateral.json is 10.4 MB and only the four bilateral_* indicators need it,
                // so it is NOT chained to the trade category any more: it loads when one of
                // those indicators is chosen. Whichever of the two files arrives second does
                // the injection, so the order the user takes does not matter.
                // Comercio directo con dos bases (producto / equivalente primario): se guardan las dos y las
                // entidades apuntan a la elegida. Antes de la inyeccion bilateral, que escribe en las dos.
                if (categoryId === 'trade') _prepareTradeBases(data);
                if (categoryId === 'trade' && _bilateralData) {
                    _injectBilateralTotals(data);
                }

                // Null out the last year if its values are <10% of the prior year's
                // across all countries - usually means the source data is mid-year
                // and would distort the map / chart endpoint.
                _trimPartialLastYear(data);

                return data;
            } catch (err) {
                console.warn(`Failed to load ${categoryId}:`, err);
                // Clear cached promise so a retry is possible
                delete _loadPromises[categoryId];
                return null;
            }
        })();

        return _loadPromises[categoryId];
    }

    function _trimPartialLastYear(data, threshold = 0.10) {
        if (!data?.years || !Array.isArray(data.years)) return;
        const last = data.years.length - 1;
        if (last < 1) return;

        // Pick a representative field by sampling the first country's totals.
        const sample = data.countries ? Object.values(data.countries)[0] : null;
        if (!sample?.totals) return;
        const fields = Object.keys(sample.totals).filter(
            f => Array.isArray(sample.totals[f])
        );
        if (!fields.length) return;

        const field = fields[0];
        let lastSum = 0, prevSum = 0;
        for (const c of Object.values(data.countries || {})) {
            const s = c.totals?.[field];
            if (!Array.isArray(s)) continue;
            const lv = s[last], pv = s[last - 1];
            if (lv != null && pv != null && pv !== 0) {
                lastSum += Math.abs(lv);
                prevSum += Math.abs(pv);
            }
        }
        if (prevSum === 0 || lastSum / prevSum >= threshold) return;

        const wipe = (entity) => {
            if (entity?.primario && typeof entity.primario === 'object') wipe(entity.primario);
            const t = entity?.totals;
            if (t) {
                for (const k of Object.keys(t)) {
                    if (Array.isArray(t[k])) t[k][last] = null;
                }
            }
            // Also blank nested item series to keep treemap/ranking in sync
            const nested = [entity?.bySpecies, entity?.byCategory, entity?.byItem];
            for (const dict of nested) {
                if (!dict) continue;
                for (const item of Object.values(dict)) {
                    if (!item) continue;
                    for (const k of Object.keys(item)) {
                        if (Array.isArray(item[k])) item[k][last] = null;
                    }
                }
            }
            if (Array.isArray(entity?.topItems)) {
                for (const it of entity.topItems) {
                    for (const k of Object.keys(it)) {
                        if (Array.isArray(it[k])) it[k][last] = null;
                    }
                }
            } else if (entity?.topItems && typeof entity.topItems === 'object') {
                for (const arr of Object.values(entity.topItems)) {
                    if (!Array.isArray(arr)) continue;
                    for (const it of arr) {
                        for (const k of Object.keys(it)) {
                            if (Array.isArray(it[k])) it[k][last] = null;
                        }
                    }
                }
            }
        };

        Object.values(data.countries || {}).forEach(wipe);
        Object.values(data.regions || {}).forEach(wipe);
        console.log(`[DATA] Trimmed partial last year (${data.years[last]}): ${field} was ${(lastSum / prevSum * 100).toFixed(1)}% of prior year`);
    }

    function _computeYieldGJSeries(gjSeries, areaSeries) {
        return _computeYieldSeries(gjSeries, areaSeries);
    }

    function _computeYieldSeries(valueSeries, areaSeries) {
        const len = Math.max(valueSeries?.length || 0, areaSeries?.length || 0);
        const out = [];
        for (let i = 0; i < len; i++) {
            const v = valueSeries?.[i];
            const a = areaSeries?.[i];
            if (v != null && a != null && Number.isFinite(v) && Number.isFinite(a) && a > 0) {
                out.push(v / a);
            } else {
                out.push(null);
            }
        }
        return out;
    }

    function _computeYieldGJ(data) {
        // Add yield_GJ to totals for countries and regions
        for (const entity of [...Object.values(data.countries || {}), ...Object.values(data.regions || {})]) {
            if (entity.totals?.production && entity.totals?.area && !entity.totals.yield) {
                entity.totals.yield = _computeYieldSeries(entity.totals.production, entity.totals.area);
            }
            if (entity.totals?.value_GJ && entity.totals?.area) {
                entity.totals.yield_GJ = _computeYieldGJSeries(entity.totals.value_GJ, entity.totals.area);
            }
            // Also for topItems
            if (Array.isArray(entity.topItems)) {
                for (const item of entity.topItems) {
                    if (item.production && item.area && !item.yield) {
                        item.yield = _computeYieldSeries(item.production, item.area);
                    }
                    if (item.value_GJ && item.area) {
                        item.yield_GJ = _computeYieldGJSeries(item.value_GJ, item.area);
                    }
                }
            }
            // Also for byCategory
            if (entity.byCategory) {
                for (const cat of Object.values(entity.byCategory)) {
                    if (cat.production && cat.area && !cat.yield) {
                        cat.yield = _computeYieldSeries(cat.production, cat.area);
                    }
                    if (cat.value_GJ && cat.area) {
                        cat.yield_GJ = _computeYieldGJSeries(cat.value_GJ, cat.area);
                    }
                }
            }
        }
    }

    function _buildSubnationalFromCropCsv(text) {
        const rows = d3.csvParse(text);
        const yearsSet = new Set();
        const countries = {};

        rows.forEach(row => {
            const iso3 = (row.iso3 || '').trim();
            const adminName = (row.admin_name || '').trim();
            const year = _num(row.year);
            if (!iso3 || !adminName || year == null) return;

            yearsSet.add(year);

            countries[iso3] = countries[iso3] || { admin1: {} };
            countries[iso3].admin1[adminName] = countries[iso3].admin1[adminName] || { name: adminName, _byYear: {} };

            const bucket = _initYearBucket(countries[iso3].admin1[adminName]._byYear, year);
            bucket.production += _num(row.production) ?? 0;
            bucket.area += _num(row.area) ?? 0;
            bucket.value_GJ += _num(row.production_kcal) ?? 0;

            const y = _num(row.yield);
            if (y != null) {
                bucket.yield_sum += y;
                bucket.yield_n += 1;
            }

            const yk = _num(row.yield_kcal_ha);
            if (yk != null) {
                bucket.yield_kcal_ha_sum += yk;
                bucket.yield_kcal_ha_n += 1;
            }
        });

        const years = Array.from(yearsSet).sort((a, b) => a - b);

        Object.values(countries).forEach(c => {
            Object.values(c.admin1).forEach(admin => {
                const byYear = admin._byYear;
                const production = years.map(y => byYear[y]?.production ?? null);
                const area = years.map(y => byYear[y]?.area ?? null);
                const value_GJ = years.map(y => byYear[y]?.value_GJ ?? null);
                const yieldArr = years.map((y, idx) => {
                    const p = production[idx];
                    const a = area[idx];
                    if (p != null && a != null && a > 0) return p / a;
                    const b = byYear[y];
                    return b?.yield_n > 0 ? b.yield_sum / b.yield_n : null;
                });

                const yield_GJ = _computeYieldGJSeries(value_GJ, area);
                admin.totals = { production, area, value_GJ, yield: yieldArr, yield_GJ };
                delete admin._byYear;
            });
        });

        return { years, countries };
    }

    // Subnacional por tema (2-dic-2026: cultivos y ganado; Juan, «mete lo que haya de subnacional»). Cada tema tiene
    // su fichero y su objeto en el mapa de provincias (los esquemas de unidades no son iguales: Chile en 9
    // macrorregiones en cultivos y en 16 regiones en ganado). Los productos de cultivos van en un fichero cada uno
    // y se cargan al elegirlos (subnational/agriculture/NNN.json).
    const SUB_TEMAS = ['agriculture', 'livestock'];
    const _subCache = {};
    let _subCat = null;
    let _subTopoPromise = null;
    const _subItemPromises = {};

    function _subTemaActivo() {
        const c = State.get('activeCategory');
        return SUB_TEMAS.includes(c) ? c : null;
    }

    async function loadSubnational(cat) {
        cat = cat || _subTemaActivo();
        if (!cat) return null;
        if (_subCache[cat]) {
            _usaSub(cat);
            return _subCache[cat].promise;
        }
        const promise = (async () => {
            try {
                _subTopoPromise = _subTopoPromise || fetch(_withVersion('data/subnational.topo.json')).then(r => r.json());
                const [data, topo] = await Promise.all([
                    fetch(_withVersion(`data/subnational_${cat}.json`)).then(r => r.json()),
                    _subTopoPromise,
                ]);
                _subCache[cat].data = data;
                _subCache[cat].topo = topo;
                _subCache[cat].geo = topojson.feature(topo, topo.objects[cat]);
                if (_subCat === cat || !_subCat) _usaSub(cat);
            } catch (err) {
                console.warn('Failed to load subnational data:', err);
            }
        })();
        _subCache[cat] = { promise };
        _subCat = cat;
        return promise;
    }

    function _usaSub(cat) {
        _subCat = cat;
        const c = _subCache[cat] || {};
        _subData = c.data || null;
        _subTopo = c.topo || null;
        _subGeo = c.geo || null;
    }

    /** Carga (una vez) el fichero de un producto de cultivos y lo pone en topItems de cada unidad. Avisa con el
     *  evento «latam:subitem» para que la vista se vuelva a pintar. */
    function ensureSubnationalItem(name) {
        const d = _subCache.agriculture?.data;
        const file = d?.itemFiles?.[name];
        if (!file) return Promise.resolve(false);
        if (_subItemPromises[name]) return _subItemPromises[name];
        _subItemPromises[name] = fetch(_withVersion(file)).then(r => r.json()).then(j => {
            for (const [iso, adms] of Object.entries(j.countries || {})) {
                for (const [adm, series] of Object.entries(adms)) {
                    const ent = d.countries?.[iso]?.admin1?.[adm];
                    if (!ent) continue;
                    ent.topItems = ent.topItems || [];
                    if (!ent.topItems.some(it => it.name === name)) ent.topItems.push({ name, ...series });
                }
            }
            window.dispatchEvent(new CustomEvent('latam:subitem', { detail: { name } }));
            return true;
        }).catch(err => { console.warn('[SUB] producto sin cargar', name, err); delete _subItemPromises[name]; return false; });
        return _subItemPromises[name];
    }

    function _injectBilateralTotals(tradeData) {
        if (!_bilateralData || !tradeData) return;
        const bYears = _bilateralData.years || [];
        const tYears = tradeData.years || [];

        function alignSeries(bSeries) {
            // Align bilateral years to trade years
            return tYears.map(y => {
                const bi = bYears.indexOf(y);
                if (bi < 0 || bi >= (bSeries || []).length) return null;
                return bSeries[bi];
            });
        }

        function computeBalance(exp, imp) {
            if (!exp || !imp) return null;
            return exp.map((e, i) => {
                if (e == null || imp[i] == null) return null;
                return Math.round((e - imp[i]) * 10) / 10;
            });
        }

        // Inject into countries
        for (const [iso3, cData] of Object.entries(_bilateralData.countries || {})) {
            const tc = tradeData.countries?.[iso3];
            if (!tc) continue;
            if (!tc.totals) tc.totals = {};
            const bExp = cData.export?.total ? alignSeries(cData.export.total) : null;
            const bImp = cData.import?.total ? alignSeries(cData.import.total) : null;
            if (bExp) tc.totals.bilateral_exports = bExp;
            if (bImp) tc.totals.bilateral_imports = bImp;
            const bal = computeBalance(bExp, bImp);
            if (bal) tc.totals.bilateral_balance = bal;
            _shareBilateralToBases(tc);
        }

        // Inject into regions
        for (const [regId, rData] of Object.entries(_bilateralData.regions || {})) {
            const tr = tradeData.regions?.[regId];
            if (!tr) continue;
            if (!tr.totals) tr.totals = {};
            const bExp = rData.export?.total ? alignSeries(rData.export.total) : null;
            const bImp = rData.import?.total ? alignSeries(rData.import.total) : null;
            if (bExp) tr.totals.bilateral_exports = bExp;
            if (bImp) tr.totals.bilateral_imports = bImp;
            const bal = computeBalance(bExp, bImp);
            if (bal) tr.totals.bilateral_balance = bal;
            _shareBilateralToBases(tr);
        }

        console.log('[DATA] Bilateral totals injected into trade data');
    }

    /* ── Bases del comercio directo (toneladas de producto / de equivalente primario) ──────────────────────────
       trade.json trae `bases` y, en cada pais y region, `totals` y `topItems` de la base por defecto (producto) y
       `primario: {totals, topItems}`. Aqui se guardan las dos en `entidad._bases` y `totals`/`topItems` apuntan
       a la elegida, asi que el resto del visor no se entera. Sin `bases` en el JSON no se hace nada. */
    let _tradeBaseId = null;

    function _tradeCatMeta() {
        return _metadata?.categories?.find(c => c.id === 'trade') || null;
    }

    function _tradeEntities(data) {
        return [...Object.values(data?.countries || {}), ...Object.values(data?.regions || {})];
    }

    function _tradeBaseDefault(data) {
        const ids = data?.bases || [];
        const d = _tradeCatMeta()?.baseDefecto;
        return ids.includes(d) ? d : ids[0];
    }

    function _prepareTradeBases(data) {
        const ids = data?.bases;
        if (!Array.isArray(ids) || ids.length < 2) return;
        const own = ids.find(id => _tradeEntities(data).every(e => !e || !e[id])) || ids[0];
        for (const e of _tradeEntities(data)) {
            if (!e) continue;
            e._bases = { [own]: { totals: e.totals, topItems: e.topItems } };
            for (const id of ids) {
                if (id !== own && e[id]?.totals) e._bases[id] = e[id];
            }
        }
        data._baseOwn = own;
        _applyTradeBase(data);
    }

    function _effectiveTradeBase(data) {
        const ids = data?.bases || [];
        const want = _tradeBaseId || State.get('tradeBase');
        return ids.includes(want) ? want : _tradeBaseDefault(data);
    }

    function _applyTradeBase(data) {
        if (!Array.isArray(data?.bases) || data.bases.length < 2) return;
        const id = _effectiveTradeBase(data);
        data._baseActive = id;
        for (const e of _tradeEntities(data)) {
            const b = e?._bases?.[id];
            if (!b) continue;
            e.totals = b.totals;
            e.topItems = b.topItems;
        }
    }

    /* los totals de cada base llevan los campos bilateral_*: se comparten entre las dos */
    function _shareBilateralToBases(entity) {
        if (!entity?._bases || !entity.totals) return;
        for (const b of Object.values(entity._bases)) {
            if (!b?.totals || b.totals === entity.totals) continue;
            for (const k of Object.keys(entity.totals)) {
                if (k.startsWith('bilateral_')) b.totals[k] = entity.totals[k];
            }
        }
    }

    /** Ids de las bases del comercio directo si el JSON cargado las trae; [] si no. */
    function getTradeBases() {
        const d = _dataStore.trade;
        return Array.isArray(d?.bases) && d.bases.length > 1 ? d.bases.slice() : [];
    }

    /** Base activa del comercio directo (id) o null si el JSON no trae bases. */
    function getTradeBase() {
        const d = _dataStore.trade;
        if (!getTradeBases().length) return null;
        return d._baseActive || _effectiveTradeBase(d);
    }

    /** Rotulo de la base activa («t de producto» / «t en equivalente primario») o ''. */
    function getTradeBaseLabel() {
        const id = getTradeBase();
        return id ? (_tradeCatMeta()?.bases?.find(b => b.id === id)?.label || '') : '';
    }

    /** Base por defecto (id) o null. */
    function getTradeBaseDefault() {
        const d = _dataStore.trade;
        return getTradeBases().length ? _tradeBaseDefault(d) : null;
    }

    /** Cambia la base: intercambia totals y topItems de cada entidad. Si el comercio aun no se ha cargado, la
        recuerda y se aplica al cargar. */
    function setTradeBase(id) {
        _tradeBaseId = id || null;
        const d = _dataStore.trade;
        if (d) _applyTradeBase(d);
        return getTradeBase();
    }

    /** Regla «0 o NA»: si el territorio es una region o America Latina y ese ano suma menos paises que n_paises,
        {n, N}; si no, null. Con datos sin `<campo>_n`, siempre null. */
    function getAggregateCount(code, year, dataField, geoLevel = 'region') {
        const data = _activeData();
        if (!data || geoLevel !== 'region' || !dataField) return null;
        const tot = data.regions?.[code]?.totals;
        const nSeries = tot?.[dataField + '_n'];
        const N = tot?.n_paises;
        const yi = data.years?.indexOf(year);
        if (!Array.isArray(nSeries) || N == null || yi == null || yi < 0) return null;
        const n = nSeries[yi];
        return n != null && n < N ? { n, N } : null;
    }

    /** Un pais sin dato ese año por la regla «0 o NA»: por que falta. {flow, from, known}
        flow = 'import' | 'export' (el flujo que aun no tiene fuente), from = primer año con fuente de ese flujo
        (null si no lo hay), known = exportaciones de ese año si las hay (solo para la balanza).
        null si los datos no traen `primer_anio_fuente` o el campo no es exports, imports ni balance. */
    function getNoDataInfo(code, year, dataField) {
        const data = _activeData();
        // 1.12 (capataz y coordinador [704e65], 5-dic-2026): partida sin cifra porque va dentro de otra
        // (quality_flag «incluido_en_<partida>»; build_all.py -> trade.json > incluido_en). Solo en la base de
        // las partidas («producto») y con un producto elegido: dice dónde está la cifra, no la rellena.
        const inc = data?.incluido_en;
        if (inc && ['exports', 'imports'].includes(dataField) && getTradeBase() === 'producto') {
            const item = State.get('cropItem');
            const r = item && item !== 'all'
                ? inc[`${code}|${dataField === 'exports' ? 'export' : 'import'}|${item}`] : null;
            if (r && Array.isArray(r.anios) && r.anios.includes(year)) {
                return { flow: null, from: null, known: null,
                         incluido: { en: r.en, nombre: r.en_nombre, nota: (EN ? r.nota_en : r.nota) || '' } };
            }
        }
        const pf = data?.primer_anio_fuente;
        if (!pf || !['exports', 'imports', 'balance'].includes(dataField)) return null;
        const yi = data.years?.indexOf(year);
        if (yi == null || yi < 0) return null;
        const e0 = pf[`${code}|export`], i0 = pf[`${code}|import`];
        let flow = null, from = null;
        if (dataField === 'exports') { flow = 'export'; from = e0 ?? null; }
        else if (dataField === 'imports') { flow = 'import'; from = i0 ?? null; }
        // la balanza necesita los dos flujos: falta el que aun no tiene fuente ese año
        else if (i0 == null || i0 > year) { flow = 'import'; from = i0 ?? null; }
        else if (e0 == null || e0 > year) { flow = 'export'; from = e0 ?? null; }
        let known = null;
        if (dataField === 'balance') {
            const exp = data.countries?.[code]?.totals?.exports?.[yi];
            if (exp != null && Number.isFinite(exp)) known = exp;
        }
        return { flow, from, known };
    }

    /** Textos de una casilla incluida en otra partida (getNoDataInfo(...).incluido): {corto, valor, motivo}.
        corto, para la celda del ranking y la tabla; valor, la línea principal del puntero; motivo, la nota de la base. */
    function incluidoTexto(inc) {
        if (!inc) return null;
        const nombre = shortItemLabel(inc.nombre || '');
        return {
            corto: t('incluido en la partida {p}', { p: inc.en }),
            valor: t('Incluido en la partida {p} ({nombre})', { p: inc.en, nombre: nombre.toLowerCase() }),
            motivo: String(inc.nota || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
        };
    }

    /** Paises sin dato ese año (null por la regla «0 o NA») para ranking y tabla. Solo con datos que traen
        `primer_anio_fuente`; con los viejos, []. */
    function getRankingGaps(year, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data?.primer_anio_fuente || geoLevel !== 'country' || !data.countries) return [];
        const yi = yearIndex(year);
        const out = [];
        for (const [code, entity] of Object.entries(data.countries)) {
            const raw = _rawSeries(code, dataField, 'country');
            if (!raw || !raw.length) continue;
            if (yi < raw.length && raw[yi] == null) out.push({ code, name: entity.name || entity.label || code, value: null });
        }
        return out.sort((a, b) => String(a.name).localeCompare(String(b.name), EN ? 'en' : 'es'));
    }

    function _activeData() {
        const catId = State.get('activeCategory');
        return _dataStore[catId] || null;
    }

    function getMetadata() { return _metadata; }
    function getGeo() { return _geo; }
    function getTopo() { return _topo; }

    function getYears() {
        const data = _activeData();
        if (data?.years) return data.years;
        return Array.from({ length: YEAR_MAX - YEAR_MIN + 1 }, (_, i) => YEAR_MIN + i);
    }

    function yearIndex(year) {
        const data = _activeData();
        if (data?.years) {
            const idx = data.years.indexOf(year);
            return idx >= 0 ? idx : year - (data.years[0] || YEAR_MIN);
        }
        return year - YEAR_MIN;
    }

    function _cloneSeries(series) {
        if (!Array.isArray(series)) return [];
        return series.slice(); // Don't trim here - trimming happens in getTimeSeries
    }

    function _activeIndicatorDataField() {
        const cat = _metadata?.categories?.find(c => c.id === State.get('activeCategory'));
        if (!cat) return null;
        const activeUnit = State.get('activeUnit');
        for (const group of (cat.indicatorGroups || [])) {
            for (const ind of (group.indicators || [])) {
                if (ind.id !== State.get('activeIndicator')) continue;
                if (activeUnit === 'GJ' && ind.dataFieldGJ) return ind.dataFieldGJ;
                return ind.dataField || null;
            }
        }
        return null;
    }

    function _rawSeries(code, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        let entity = null;
        if (geoLevel === 'country') entity = data.countries?.[code];
        if (geoLevel === 'region') entity = data.regions?.[code];
        if (!entity) return [];

        const cropItem = State.get('cropItem');
        const cropCategory = State.get('cropCategory');

        // Filter by specific crop item
        if (cropItem && cropItem !== 'all') {
            if (State.get('activeCategory') === 'landuse' && entity.totals) {
                const field = _landuseFieldFromItemName(cropItem);
                const arr = entity.totals[field];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
            // Check bySpecies / byCategory / byItem dicts
            const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
            if (bySub && bySub[cropItem]) {
                const arr = bySub[cropItem][dataField] || bySub[cropItem];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
            // Check topItems array (agriculture: [{name, production[], area[], ...}])
            if (Array.isArray(entity.topItems)) {
                const item = entity.topItems.find(it => it.name === cropItem);
                if (item && Array.isArray(item[dataField])) {
                    return _cloneSeries(item[dataField]);
                }
            }
            // Check topItems dict (trade: {exports:[{name,code,values[]}], imports:[...]})
            if (entity.topItems && typeof entity.topItems === 'object' && !Array.isArray(entity.topItems)) {
                for (const subItems of _tradeLists(entity.topItems, dataField)) {
                    if (!Array.isArray(subItems)) continue;
                    const item = subItems.find(it => it.name === cropItem || it.code === cropItem);
                    if (item) {
                        const arr = _itemValueSeries(item, dataField);
                        if (Array.isArray(arr)) return _cloneSeries(arr);
                    }
                }
            }
        }

        // Filter by crop category (e.g. "Cereals", "Sugar Crops")
        if (cropCategory && cropCategory !== 'all') {
            if (entity.byCategory && entity.byCategory[cropCategory]) {
                const arr = entity.byCategory[cropCategory][dataField];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
        }

        // If the user explicitly filtered by an item or category, do NOT
        // silently fall back to the country total. That was the cause of the
        // "millions of workers in olive groves" bug — selecting Olivar would
        // show the whole country's agricultural workforce because Olivar's
        // own series wasn't found for the active year.
        if ((cropItem && cropItem !== 'all') || (cropCategory && cropCategory !== 'all')) {
            return [];
        }

        return _cloneSeries(entity.totals?.[dataField]);
    }

    function _rawSubnationalSeries(iso3, adminName, dataField) {
        if (!_subData) return [];
        const entity = _subData.countries?.[iso3]?.admin1?.[adminName];
        if (!entity) return [];

        const cropItem = State.get('cropItem');
        const cropCategory = State.get('cropCategory');

        // Filter by specific crop item
        if (cropItem && cropItem !== 'all') {
            // cultivos: el producto llega en su fichero; mientras tanto, sin serie (el evento repinta al cargar)
            if (_subData.itemFiles?.[cropItem] && !(entity.topItems || []).some(it => it.name === cropItem)) {
                ensureSubnationalItem(cropItem);
                return [];
            }
            if (State.get('activeCategory') === 'landuse' && entity.totals) {
                const field = _landuseFieldFromItemName(cropItem);
                const arr = entity.totals[field];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
            // Check bySpecies / byCategory / byItem dicts
            const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
            if (bySub && bySub[cropItem]) {
                const arr = bySub[cropItem][dataField] || bySub[cropItem];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
            // Check topItems array (agriculture: [{name, production[], area[], ...}])
            if (Array.isArray(entity.topItems)) {
                const item = entity.topItems.find(it => it.name === cropItem);
                if (item && Array.isArray(item[dataField])) {
                    return _cloneSeries(item[dataField]);
                }
            }
            // Check topItems dict (trade: {exports:[{name,code,values[]}], imports:[...]})
            if (entity.topItems && typeof entity.topItems === 'object' && !Array.isArray(entity.topItems)) {
                for (const subItems of Object.values(entity.topItems)) {
                    if (!Array.isArray(subItems)) continue;
                    const item = subItems.find(it => it.name === cropItem || it.code === cropItem);
                    if (item) {
                        const arr = _itemValueSeries(item, dataField);
                        if (Array.isArray(arr)) return _cloneSeries(arr);
                    }
                }
            }
        }

        // Filter by crop category (e.g. "Cereals", "Sugar Crops")
        if (cropCategory && cropCategory !== 'all') {
            if (entity.byCategory && entity.byCategory[cropCategory]) {
                const arr = entity.byCategory[cropCategory][dataField];
                if (Array.isArray(arr)) return _cloneSeries(arr);
            }
        }

        // Same defensive guard as _rawSeries: don't substitute the entity
        // total when the user has an item/category filter active.
        if ((cropItem && cropItem !== 'all') || (cropCategory && cropCategory !== 'all')) {
            return [];
        }

        return _cloneSeries(entity.totals?.[dataField]);
    }

    function _sumSeries(seriesList) {
        const maxLen = d3.max(seriesList, s => s?.length || 0) || 0;
        const out = Array(maxLen).fill(null);
        for (let i = 0; i < maxLen; i++) {
            let acc = 0;
            let has = false;
            seriesList.forEach(series => {
                const v = series?.[i];
                if (v != null && Number.isFinite(v)) {
                    acc += v;
                    has = true;
                }
            });
            out[i] = has ? acc : null;
        }
        return out;
    }

    function _latamTotalSeries(dataField, geoLevel) {
        const data = _activeData();
        if (!data) return [];

        const fromRegions = data.regions?.latin_america?.totals?.[dataField];
        if (fromRegions?.length) return _cloneSeries(fromRegions);

        if (geoLevel === 'region' && data.regions) {
            const regionSeries = Object.entries(data.regions)
                .filter(([rid]) => rid !== 'latin_america')
                .map(([, r]) => r?.totals?.[dataField])
                .filter(Boolean);
            if (regionSeries.length) return _sumSeries(regionSeries);
        }

        if (data.countries) {
            const countrySeries = Object.values(data.countries)
                .map(c => c?.totals?.[dataField])
                .filter(Boolean);
            if (countrySeries.length) return _sumSeries(countrySeries);
        }

        return [];
    }

    function _subnationalCountryTotalSeries(iso3, dataField) {
        const data = _activeData();
        return _cloneSeries(data?.countries?.[iso3]?.totals?.[dataField]);
    }

    function _seriesToIndex100(series) {
        if (!series.length) return [];
        const base = series.find(v => v != null && Number.isFinite(v) && v !== 0);
        if (base == null) return series.map(() => null);
        return series.map(v => (v != null && Number.isFinite(v) ? (v / base) * 100 : null));
    }

    function _seriesToSharePct(series, totalSeries) {
        const len = Math.max(series.length, totalSeries.length);
        const out = Array(len).fill(null);
        for (let i = 0; i < len; i++) {
            const v = series[i];
            const t = totalSeries[i];
            if (v != null && t != null && Number.isFinite(v) && Number.isFinite(t) && t !== 0) {
                out[i] = (v / t) * 100;
            }
        }
        return out;
    }

    function _territoryTotalSeries(code, dataField, geoLevel) {
        const data = _activeData();
        if (!data) return [];
        let entity = null;
        if (geoLevel === 'country') entity = data.countries?.[code];
        if (geoLevel === 'region') entity = data.regions?.[code];
        if (!entity) return [];
        return _cloneSeries(entity.totals?.[dataField]);
    }

    function _transformSeries(series, dataField, geoLevel, code) {
        const mode = State.get('axisMode') || 'absolute';
        const raw = _cloneSeries(series);
        if (mode === 'absolute') return raw;
        if (mode === 'index') return _seriesToIndex100(raw);
        if (mode === 'pct_territory') {
            const total = _territoryTotalSeries(code, dataField, geoLevel);
            return _seriesToSharePct(raw, total);
        }
        if (mode === 'pct_total') {
            // Con producto elegido: producto aqui / ese producto en America Latina (de la base). Sin ese total la
            // serie queda en hueco: ni suma de los top 20 de cada pais ni el total de todos los productos.
            const itemName = State.get('cropItem');
            const total = itemName && itemName !== 'all'
                ? _latamItemTotalSeries(itemName, dataField, geoLevel)
                : _latamTotalSeries(dataField, geoLevel);
            return _seriesToSharePct(raw, total);
        }
        return raw;
    }

    function _transformSubnationalSeries(series, dataField, iso3, adminName) {
        const mode = State.get('axisMode') || 'absolute';
        const raw = _cloneSeries(series);
        if (mode === 'absolute') return raw;
        if (mode === 'index') return _seriesToIndex100(raw);
        if (mode === 'pct_territory') {
            // % over all crops within this province
            if (adminName && _subData) {
                const entity = _subData.countries?.[iso3]?.admin1?.[adminName];
                const total = _cloneSeries(entity?.totals?.[dataField]);
                return _seriesToSharePct(raw, total);
            }
            const total = _subnationalCountryTotalSeries(iso3, dataField);
            return _seriesToSharePct(raw, total);
        }
        if (mode === 'pct_total') {
            const total = _subnationalCountryTotalSeries(iso3, dataField);
            return _seriesToSharePct(raw, total);
        }
        return raw;
    }

    function getValue(iso3, year, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return null;

        const yi = yearIndex(year);
        if (yi < 0 || !data.years || yi >= data.years.length) return null;

        const raw = _rawSeries(iso3, dataField, geoLevel);
        if (!raw.length) return null;
        const transformed = _transformSeries(raw, dataField, geoLevel, iso3);
        return transformed[yi] ?? null;
    }

    /* Parte estimada (0-100) de la cifra de un territorio y ano, tal como la publica la base en <campo>_est.
       Lee la serie cruda, sin las transformaciones de indice o porcentaje. null si no hay marca. */
    function getEstShare(code, year, dataField, geoLevel = 'country') {
        if (geoLevel === 'subnational') {
            // code = "ISO3|unidad"; la marca _est del fichero subnacional, igual que en el nivel país
            if (!_subData || !dataField || !code) return null;
            const [iso3, adm] = String(code).split('|');
            const raw = _rawSubnationalSeries(iso3, adm, dataField + '_est');
            const i = _subData.years.indexOf(year);
            const v = i >= 0 ? raw?.[i] : null;
            return v == null || Number.isNaN(v) ? null : Number(v);
        }
        const data = _activeData();
        if (!data || !dataField) return null;
        let field = dataField + '_est';
        const cropItem = State.get('cropItem');
        if (State.get('activeCategory') === 'landuse' && cropItem && cropItem !== 'all') {
            field = _landuseFieldFromItemName(cropItem) + '_est';
        }
        const raw = _rawSeries(code, field, geoLevel);
        if (!raw || !raw.length) return null;
        const i = data.years.indexOf(year);
        const v = i >= 0 ? raw[i] : null;
        return v == null || Number.isNaN(v) ? null : Number(v);
    }

    function hasEstimateField(dataField) {
        if (State.get('geoLevel') === 'subnational') {
            const c = Object.values(_subData?.countries || {})[0];
            const a = c && Object.values(c.admin1 || {})[0];
            return Array.isArray(a?.totals?.[dataField + '_est']);
        }
        const data = _activeData();
        if (!data?.countries || !dataField) return false;
        const first = Object.values(data.countries)[0];
        return Array.isArray(first?.totals?.[dataField + '_est']);
    }

    function getSubnationalValue(iso3, adminName, year, dataField) {
        if (!_subData) return null;
        const yi = _subData.years.indexOf(year);
        if (yi < 0) return null;
        const raw = _rawSubnationalSeries(iso3, adminName, dataField);
        if (!raw.length) return null;
        const transformed = _transformSubnationalSeries(raw, dataField, iso3, adminName);
        return transformed[yi] ?? null;
    }

    function getTimeSeries(code, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const raw = _rawSeries(code, dataField, geoLevel);
        if (!raw.length) return [];
        const series = _transformSeries(raw, dataField, geoLevel, code);

        const result = data.years.map((year, i) => ({ year, value: series[i] }))
            .filter(d => d.value != null);
        // Trim trailing zeros (e.g. 2024 with no data yet)
        while (result.length > 0 && (result[result.length - 1].value === 0 || result[result.length - 1].value == null)) {
            result.pop();
        }
        return result;
    }

    function _rawSeriesToYearRows(years, series) {
        if (!Array.isArray(years) || !Array.isArray(series)) return [];
        return years.map((year, i) => ({ year, value: series[i] ?? null }))
            .filter(d => d.value != null && Number.isFinite(d.value));
    }

    function getOriginalTimeSeries(code, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];
        return _rawSeriesToYearRows(data.years, _rawSeries(code, dataField, geoLevel));
    }

    function getObservationPoints(code, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data || (State.get('axisMode') || 'absolute') !== 'absolute') return [];

        let entity = null;
        if (geoLevel === 'country') entity = data.countries?.[code];
        if (geoLevel === 'region') entity = data.regions?.[code];
        if (!entity) return [];

        const points = entity.observations?.[dataField];
        if (!Array.isArray(points)) return [];
        return points
            .filter(point => point && Number.isFinite(point.year) && Number.isFinite(point.value))
            .map(point => ({ ...point }));
    }

    function getSubnationalTimeSeries(iso3, adminName, dataField) {
        if (!_subData) return [];
        const raw = _rawSubnationalSeries(iso3, adminName, dataField);
        if (!raw.length) return [];
        const series = _transformSubnationalSeries(raw, dataField, iso3, adminName);
        const result = _subData.years.map((year, i) => ({ year, value: series[i] }))
            .filter(d => d.value != null);
        // Trim trailing zeros (e.g. 2024 with no data yet)
        while (result.length > 0 && (result[result.length - 1].value === 0 || result[result.length - 1].value == null)) {
            result.pop();
        }
        return result;
    }

    function getOriginalSubnationalTimeSeries(iso3, adminName, dataField) {
        if (!_subData) return [];
        return _rawSeriesToYearRows(_subData.years, _rawSubnationalSeries(iso3, adminName, dataField));
    }

    function getRanking(year, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const yi = yearIndex(year);
        const entries = [];
        const source = geoLevel === 'country' ? data.countries : data.regions;
        if (!source) return [];

        for (const [code, entity] of Object.entries(source)) {
            // Skip aggregate entries from rankings (latin_america is the total, not a region)
            if (geoLevel === 'region' && code === 'latin_america') continue;
            // Use _rawSeries to respect crop/item filtering (cropItem, cropCategory)
            const raw = _rawSeries(code, dataField, geoLevel);
            if (raw && raw.length > 0) {
                const series = _transformSeries(raw, dataField, geoLevel, code);
                if (yi >= series.length || series[yi] == null) continue;
                entries.push({
                    code,
                    name: entity.name || entity.label || code,
                    value: series[yi],
                });
            }
        }

        entries.sort((a, b) => b.value - a.value);
        entries.forEach((e, i) => e.rank = i + 1);
        return entries;
    }

    function getSubnationalRanking(year, dataField, iso3) {
        if (!_subData) return [];
        const yi = _subData.years.indexOf(year);
        if (yi < 0) return [];

        const entries = [];
        const countries = iso3 ? { [iso3]: _subData.countries[iso3] } : _subData.countries;

        for (const [cIso, cData] of Object.entries(countries)) {
            if (!cData?.admin1) continue;
            for (const [adminName, admin] of Object.entries(cData.admin1)) {
                const raw = admin.totals?.[dataField];
                if (raw) {
                    const series = _transformSubnationalSeries(raw, dataField, cIso, adminName);
                    if (series[yi] == null) continue;
                    entries.push({
                        code: `${cIso}::${adminName}`,
                        iso3: cIso,
                        adminName,
                        name: adminName,
                        value: series[yi],
                    });
                }
            }
        }

        entries.sort((a, b) => b.value - a.value);
        entries.forEach((e, i) => e.rank = i + 1);
        return entries;
    }

    function getTopItems(code, geoLevel = 'country', subKey = null) {
        const data = _activeData();
        if (!data) return [];

        const entity = geoLevel === 'country' ? data.countries?.[code] : data.regions?.[code];
        if (!entity) return [];
        
        // Dynamically compute top items if not present
        if (!entity.topItems && data.years) {
            const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
            if (bySub) {
                const yrIdx = data.years.length - 1;
                const preferredField = _activeIndicatorDataField();
                const items = Object.keys(bySub).map(k => {
                    const out = { name: k, code: k };
                    let vals = [];
                    const itemData = bySub[k];
                    if (itemData && typeof itemData === 'object') {
                        const keys = Object.keys(itemData).filter(key => Array.isArray(itemData[key]));
                        keys.forEach(key => { out[key] = itemData[key]; });
                        vals = itemData[preferredField] || itemData.values || itemData.production || itemData[keys[0]] || [];
                    }
                    out.value = vals[yrIdx] || 0;
                    return out;
                }).sort((a, b) => b.value - a.value);
                entity.topItems = { default: items };
            }
        }

        if (!entity.topItems) return [];

        if (Array.isArray(entity.topItems)) return entity.topItems;
        if (subKey && entity.topItems[subKey]) return entity.topItems[subKey];

        for (const val of Object.values(entity.topItems)) {
            if (Array.isArray(val)) return val;
        }
        return [];
    }

    /**
     * Rank items (products/species) within an entity for a given year & dataField.
     * Works with agriculture topItems (array of {name, production[], area[], value_GJ[]}),
     * trade topItems (dict {exports:[], imports:[]}),
     * and livestock bySpecies (dict {name: {heads[], grass_intake[], lu[]}}).
     */
    function _landuseFieldFromItemName(itemName) {
        // Usos de land_use_long (unidad de datos 1.10.2): etiqueta en español -> campo de totals.
        const explicit = {
            'Tierra de cultivo': 'cropland',
            'Pastos': 'pasture',
            'Bosque': 'forest',
            'Otra vegetación natural': 'other_natural',
            'Urbano': 'urban',
        };
        return explicit[itemName] || String(itemName || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    }

    /* Comercio directo con un producto: exportaciones e importaciones se buscan cada una en su lista (antes se
       tomaba la primera lista donde apareciera el nombre, y «Importaciones» de un producto pintaba sus
       exportaciones). Si el producto no esta en esa lista, hueco. */
    function _tradeLists(topItems, dataField) {
        const key = { exports: 'exports', imports: 'imports' }[String(dataField || '').replace(/_GJ$/, '')];
        if (key && Array.isArray(topItems?.[key])) return [topItems[key]];
        return Object.values(topItems || {});
    }

    function _topItemsKeyForDataField(dataField) {
        const base = String(dataField || '').replace(/_GJ$/, '');
        const mapping = { exports: 'exports', imports: 'imports', balance: 'exports' };
        return mapping[base] || base;
    }

    function _itemValueSeries(item, dataField) {
        if (!item || typeof item !== 'object') return null;
        const field = String(dataField || '');
        if (Array.isArray(item[field])) return item[field];
        if (field.endsWith('_GJ') && Array.isArray(item.values_GJ)) return item.values_GJ;
        const base = field.replace(/_GJ$/, '');
        if (Array.isArray(item[base])) return item[base];
        if (Array.isArray(item.values)) return item.values;
        return null;
    }

    function _rawItemSeriesForEntity(entity, itemName, dataField) {
        if (!entity || !itemName) return null;

        const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
        const subEntry = bySub?.[itemName];
        if (subEntry) {
            if (Array.isArray(subEntry)) return _cloneSeries(subEntry);
            const arr = subEntry[dataField] || _itemValueSeries(subEntry, dataField);
            if (Array.isArray(arr)) return _cloneSeries(arr);
        }

        if (entity.topItems) {
            if (Array.isArray(entity.topItems)) {
                const item = entity.topItems.find(it => it.name === itemName || it.code === itemName);
                const arr = item ? _itemValueSeries(item, dataField) : null;
                if (Array.isArray(arr)) return _cloneSeries(arr);
            } else if (typeof entity.topItems === 'object') {
                for (const subItems of _tradeLists(entity.topItems, dataField)) {
                    if (!Array.isArray(subItems)) continue;
                    const item = subItems.find(it => it.name === itemName || it.code === itemName);
                    const arr = item ? _itemValueSeries(item, dataField) : null;
                    if (Array.isArray(arr)) return _cloneSeries(arr);
                }
            }
        }

        if (State.get('activeCategory') === 'landuse' && entity.totals) {
            const field = _landuseFieldFromItemName(itemName);
            const arr = entity.totals[field];
            if (Array.isArray(arr)) return _cloneSeries(arr);
        }

        return null;
    }

    function _latamItemTotalSeries(itemName, dataField, geoLevel) {
        const data = _activeData();
        if (!data || !itemName) return [];

        // Solo el total que publica la base para America Latina. Antes, si no estaba, se sumaban los productos de
        // cada pais o region; como cada uno solo trae sus 20 productos mayores, esa suma era incompleta (un
        // denominador inventado). Sin total de la base: [] y el porcentaje queda en hueco.
        const latamArr = _rawItemSeriesForEntity(data.regions?.latin_america, itemName, dataField);
        if (latamArr?.length) return latamArr;
        return [];
    }

    /* Productos elegidos sin total de America Latina en la base, con «% del producto en AL» activo: cada uno con el
       numero de territorios que tienen dato ese año y quedan en hueco. [] si no hay ninguno. */
    function getPctTotalGaps(year, dataField, geoLevel = State.get('geoLevel')) {
        const data = _activeData();
        if (!data || (State.get('axisMode') || 'absolute') !== 'pct_total' || geoLevel === 'subnational') return [];
        const sel = State.get('selectedItems');
        const crop = State.get('cropItem');
        const items = Array.isArray(sel) && sel.length ? sel : (crop && crop !== 'all' ? [crop] : []);
        const yi = yearIndex(year);
        const out = [];
        items.forEach(itemName => {
            if (_latamItemTotalSeries(itemName, dataField, geoLevel).length) return;
            const source = geoLevel === 'region' ? data.regions : data.countries;
            let n = 0;
            Object.entries(source || {}).forEach(([code, ent]) => {
                if (code === 'latin_america') return;
                const arr = _rawItemSeriesForEntity(ent, itemName, dataField);
                if (Array.isArray(arr) && arr[yi] != null && Number.isFinite(arr[yi])) n++;
            });
            out.push({ item: itemName, n });
        });
        return out;
    }

    function _transformItemSeries(series, itemName, dataField, geoLevel, code) {
        const mode = State.get('axisMode') || 'absolute';
        const raw = _cloneSeries(series);
        if (mode === 'absolute') return raw;
        if (mode === 'index') return _seriesToIndex100(raw);
        if (mode === 'pct_territory') {
            const total = _territoryTotalSeries(code, dataField, geoLevel);
            return _seriesToSharePct(raw, total);
        }
        if (mode === 'pct_total') {
            // Sin total de AL de ese producto en la base: hueco (ver _latamItemTotalSeries)
            return _seriesToSharePct(raw, _latamItemTotalSeries(itemName, dataField, geoLevel));
        }
        return raw;
    }

    function getItemRanking(code, year, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const entity = geoLevel === 'country' ? data.countries?.[code] : data.regions?.[code];
        if (!entity) return [];

        const yi = yearIndex(year);
        const entries = [];
        const catId = State.get('activeCategory');

        // Source 1: topItems - individual products (agriculture, trade)
        // Check this FIRST so that topItems take priority over byCategory
        // (regions have both byCategory for aggregates and topItems for individual crops)
        if (entity.topItems) {
            const items = Array.isArray(entity.topItems) ? entity.topItems : null;
            // Trade: topItems is a dict {exports:[], imports:[]}
            if (!items && typeof entity.topItems === 'object') {
                // For trade, try to find subKey matching dataField
                let subItems = null;
                if (entity.topItems[dataField]) {
                    subItems = entity.topItems[dataField];
                } else {
                    // Try mapping: exports ? exports, imports ? imports, balance ? exports
                    const key = _topItemsKeyForDataField(dataField) || Object.keys(entity.topItems)[0];
                    subItems = entity.topItems[key];
                }
                if (Array.isArray(subItems)) {
                    subItems.forEach(item => {
                        // Trade items have {name, code, values[]}
                        const arr = _itemValueSeries(item, dataField);
                        if (Array.isArray(arr) && arr[yi] != null) {
                            entries.push({ code: item.code || item.name, name: item.name, value: Math.abs(arr[yi]) });
                        }
                    });
                }
            } else if (items) {
                // Agriculture: topItems is array of {name, production[], area[], value_GJ[]}
                items.forEach(item => {
                    const arr = item[dataField];
                    if (Array.isArray(arr) && arr[yi] != null) {
                        entries.push({ code: item.name, name: item.name, value: arr[yi] });
                    }
                });
            }
        }

        // Source 2: bySpecies / byCategory / byItem dicts (livestock, landuse, etc.)
        // Only used as fallback when topItems didn't produce results
        if (entries.length === 0) {
            const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
            if (bySub) {
                for (const [itemName, itemData] of Object.entries(bySub)) {
                    if (!itemData || typeof itemData !== 'object') continue;
                    const arr = itemData[dataField];
                    if (Array.isArray(arr) && arr[yi] != null) {
                        entries.push({ code: itemName, name: itemName, value: arr[yi] });
                    }
                }
            }
        }

        // Source 3: land-use data stores each use as a totals field rather than
        // a nested item dictionary. Treat those fields as facetable items.
        if (entries.length === 0 && catId === 'landuse' && Array.isArray(data.items) && entity.totals) {
            data.items.forEach(item => {
                const name = item.name || item.label || item.code;
                const field = _landuseFieldFromItemName(name);
                const arr = entity.totals[field];
                if (Array.isArray(arr) && arr[yi] != null) {
                    entries.push({ code: field, name, value: arr[yi] });
                }
            });
        }

        entries.sort((a, b) => b.value - a.value);
        entries.forEach((e, i) => e.rank = i + 1);
        return entries;
    }

    /* Ranking de productos de un territorio en la metrica activa (axisMode). El visor no estima: el porcentaje es
       parte / total del mismo año, con totales que publica la base.
         pct_territory: producto / total del territorio (suma de todos sus productos, totals.<campo>).
         pct_total:     producto en el territorio / ese producto en America Latina (regions.latin_america).
       Si falta el denominador la cifra queda como hueco (no sale en el ranking) y se cuenta en `missing`. */
    function getItemRankingInMode(code, year, dataField, geoLevel = 'country', mode = State.get('axisMode') || 'absolute') {
        const raw = getItemRanking(code, year, dataField, geoLevel);
        if (mode === 'absolute' || mode === 'index') return { entries: raw, missing: 0 };
        const data = _activeData();
        const yi = yearIndex(year);
        const entity = geoLevel === 'country' ? data?.countries?.[code] : data?.regions?.[code];
        const latam = data?.regions?.latin_america;
        let missing = 0;
        const out = [];
        raw.forEach(e => {
            let den = null;
            if (mode === 'pct_territory') {
                if (State.get('activeCategory') === 'landuse') den = entity?.totals?.total_land?.[yi];
                else den = entity?.totals?.[dataField]?.[yi];
            } else if (mode === 'pct_total') {
                const arr = _rawItemSeriesForEntity(latam, e.name, dataField);
                den = Array.isArray(arr) ? arr[yi] : null;
                if (den != null) den = Math.abs(den);   // en comercio getItemRanking usa |valor|
            }
            if (den == null || !Number.isFinite(den) || den === 0) { missing++; return; }
            out.push({ ...e, raw: e.value, total: den, value: (e.value / den) * 100 });
        });
        out.sort((a, b) => b.value - a.value);
        out.forEach((e, i) => e.rank = i + 1);
        return { entries: out, missing };
    }

    /**
     * Get time series for a specific item within an entity.
     * Returns [{year, value}] array compatible with trend-view.
     */
    function getItemTimeSeries(code, itemName, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const entity = geoLevel === 'country' ? data.countries?.[code] : data.regions?.[code];
        if (!entity || !data.years) return [];

        const arr = _rawItemSeriesForEntity(entity, itemName, dataField);

        if (!Array.isArray(arr)) return [];

        const transformed = _transformItemSeries(arr, itemName, dataField, geoLevel, code);
        const result = data.years.map((year, i) => ({ year, value: transformed[i] ?? null }))
            .filter(d => d.value != null);
        // Trim trailing zeros (e.g. 2024 with no data yet)
        while (result.length > 0 && (result[result.length - 1].value === 0 || result[result.length - 1].value == null)) {
            result.pop();
        }
        return result;
    }

    function getOriginalItemTimeSeries(code, itemName, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const entity = geoLevel === 'country' ? data.countries?.[code] : data.regions?.[code];
        if (!entity || !data.years) return [];

        const arr = _rawItemSeriesForEntity(entity, itemName, dataField);
        return _rawSeriesToYearRows(data.years, arr);
    }

    /**
     * Get list of available item names for an entity (for faceted trend).
     */
    function getItemNames(code, dataField, geoLevel = 'country') {
        const data = _activeData();
        if (!data) return [];

        const entity = geoLevel === 'country' ? data.countries?.[code] : data.regions?.[code];
        if (!entity) return [];

        // bySpecies/byCategory/byItem
        const bySub = entity.bySpecies || entity.byCategory || entity.byItem;
        // especies (heads) y productos animales (animal_t) conviven en bySpecies: cada uno con su indicador
        if (bySub) return Object.keys(bySub).filter(k => !dataField || bySub[k]?.[dataField] === undefined || Array.isArray(bySub[k][dataField]));

        if (State.get('activeCategory') === 'landuse' && Array.isArray(data.items)) {
            return data.items.map(it => it.name || it.label || String(it.code));
        }

        // topItems
        if (entity.topItems) {
            if (Array.isArray(entity.topItems)) {
                return entity.topItems.map(it => it.name);
            }
            // Trade dict
            const allNames = new Set();
            for (const subItems of Object.values(entity.topItems)) {
                if (Array.isArray(subItems)) {
                    subItems.forEach(it => allNames.add(it.name));
                }
            }
            return [...allNames];
        }

        return [];
    }

    function getCategoryBreakdown(regionId) {
        const data = _activeData();
        if (!data) return null;
        const region = data.regions?.[regionId];
        return region ? (region.byCategory || null) : null;
    }

    function getCategories() {
        const data = _activeData();
        const raw = data?.categories || data?.species || data?.items || [];
        return raw.map(c => typeof c === 'string' ? c : (c?.name || c?.label || String(c)));
    }

    function getCountryCodes() {
        const data = _activeData();
        if (data?.countries) return Object.keys(data.countries);
        return Object.keys(COUNTRIES);
    }

    function getCountryName(iso3) {
        if (iso3 === 'latin_america') return t('América Latina');
        if (REGIONS[iso3]?.label) return REGIONS[iso3].label;
        if (COUNTRIES[iso3]?.name) return COUNTRIES[iso3].name;
        for (const data of Object.values(_dataStore)) {
            if (data?.countries?.[iso3]?.name) return data.countries[iso3].name;
            // Also check regions (for codes like 'latin_america', 'andean', etc.)
            if (data?.regions?.[iso3]) return data.regions[iso3].name || data.regions[iso3].label || iso3;
        }
        return COUNTRIES[iso3]?.name || iso3;
    }

    function getDatasetMetadata(categoryId = State.get('activeCategory')) {
        return _dataStore?.[categoryId]?.metadata || null;
    }

    function getSubnationalGeo(iso3) {
        if (!_subGeo) return null;
        if (!iso3) return _subGeo;
        return {
            type: 'FeatureCollection',
            features: _subGeo.features.filter(f => f.properties.iso3 === iso3),
        };
    }

    function getSubnationalTopo() { return _subTopo; }
    function getSubnationalData() { return _subData; }
    function isSubnationalLoaded() {
        const cat = _subTemaActivo();
        if (cat && _subCat !== cat && _subCache[cat]?.data) _usaSub(cat);
        return cat != null && _subCat === cat && _subData != null && _subTopo != null;
    }

    function getAdmin1Names(iso3) {
        if (!_subData?.countries?.[iso3]?.admin1) return [];
        return Object.keys(_subData.countries[iso3].admin1);
    }

    function hasSubnationalData(iso3, dataField = null) {
        const admin1 = _subData?.countries?.[iso3]?.admin1;
        if (!admin1) return false;
        if (!dataField) return Object.keys(admin1).length > 0;

        return Object.values(admin1).some(admin => {
            const series = admin?.totals?.[dataField];
            return Array.isArray(series) && series.some(v => v != null && Number.isFinite(v));
        });
    }

    function getSubnationalCountries(dataField = null) {
        if (!_subData) return [];
        const countries = Object.keys(_subData.countries);
        if (!dataField) return countries;
        return countries.filter(iso3 => hasSubnationalData(iso3, dataField));
    }

    function getSubnationalTopItems(iso3, adminName) {
        if (!_subData) return [];
        return _subData.countries?.[iso3]?.admin1?.[adminName]?.topItems || [];
    }

    // -- Bilateral trade --
    async function loadBilateral() {
        if (_bilateralPromise) return _bilateralPromise;
        _bilateralPromise = (async () => {
            try {
                const cat = _metadata?.categories?.find(c => c.id === 'trade');
                const url = cat?.dataFiles?.bilateral || 'data/bilateral.json';
                _bilateralData = await fetch(_withVersion(url)).then(r => r.json());
                console.log(`[DATA] Bilateral loaded: ${Object.keys(_bilateralData.countries).length} countries`);
                // Trade may already be in memory (it no longer waits for this file), in which
                // case its bilateral_* totals are still missing. Fill them in now.
                if (_dataStore.trade) _injectBilateralTotals(_dataStore.trade);
            } catch (err) {
                console.warn('Failed to load bilateral data:', err);
            }
        })();
        return _bilateralPromise;
    }

    // -- Procedencia por casilla (data/procedencia/, hecho por build/v2/build_procedencia.py) --
    // Se pide bajo demanda, un fichero por tema y territorio, solo si metadata.json lo declara.
    const _procCache = {};      // 'tema/ent' -> objeto | null (no hay fichero)
    const _procPromises = {};
    let _procCodigos = null;
    let _procCodigosPromise = null;

    function _procDeclarados() {
        return new Set(_metadata?.procedencia_ficheros || []);
    }

    function _loadProcCodigos() {
        if (_procCodigosPromise) return _procCodigosPromise;
        const url = 'data/procedencia/codigos.json';
        _procCodigosPromise = _procDeclarados().has(url)
            ? fetch(_withVersion(url)).then(r => (r.ok ? r.json() : null))
                .then(d => { _procCodigos = d; return d; })
                .catch(() => null)
            : Promise.resolve(null);
        return _procCodigosPromise;
    }

    function loadProcedencia(tema, ent) {
        const key = `${tema}/${ent}`;
        if (key in _procCache) return Promise.resolve(_procCache[key]);
        if (_procPromises[key]) return _procPromises[key];
        const url = `data/procedencia/${tema}/${ent}.json`;
        if (!_procDeclarados().has(url)) {
            _procCache[key] = null;
            return Promise.resolve(null);
        }
        _procPromises[key] = Promise.all([
            _loadProcCodigos(),
            fetch(_withVersion(url)).then(r => (r.ok ? r.json() : null)),
        ]).then(([cod, obj]) => {
            _procCache[key] = cod && obj ? obj : null;
            return _procCache[key];
        }).catch(() => {
            _procCache[key] = null;
            return null;
        });
        return _procPromises[key];
    }

    /* undefined = aun no cargado; null = sin fichero; objeto = {y0, t, i} */
    function getProcedenciaSync(tema, ent) {
        return _procCache[`${tema}/${ent}`];
    }

    /* Casilla de un año: undefined = la serie no esta en el fichero; null = sin valor ese año;
       entero = indice de codigos.json; lista [i, por mil, ...] = reparto del volumen. Series por tramos
       [n1, casilla1, n2, casilla2, ...] desde y0. */
    function procedenciaCelda(obj, campo, item, year) {
        if (!obj) return undefined;
        // Comercio 1.11: «p» es la procedencia del equivalente primario; la de fuera, la de toneladas de producto.
        if (obj.p && getTradeBase() === 'primario') obj = obj.p;
        const s = item ? obj.i?.[campo]?.[item] : obj.t?.[campo];
        if (!Array.isArray(s)) return undefined;
        let i = year - obj.y0;
        if (i < 0) return null;
        for (let p = 0; p < s.length; p += 2) {
            if (i < s[p]) return s[p + 1];
            i -= s[p];
        }
        return null;
    }

    function getProcedenciaCodigos() { return _procCodigos; }

    function isBilateralLoaded() { return _bilateralData != null; }
    function getBilateralData() { return _bilateralData; }

    function getBilateralPartners(code, element, geoLevel = 'country') {
        if (!_bilateralData) return {};
        const source = geoLevel === 'country'
            ? _bilateralData.countries?.[code]
            : _bilateralData.regions?.[code];
        return source?.[element]?.partners || {};
    }

    function getBilateralItems(code, element, geoLevel = 'country') {
        if (!_bilateralData) return {};
        const source = geoLevel === 'country'
            ? _bilateralData.countries?.[code]
            : _bilateralData.regions?.[code];
        return source?.[element]?.items || {};
    }

    function getBilateralTotal(code, element, geoLevel = 'country') {
        if (!_bilateralData) return [];
        const source = geoLevel === 'country'
            ? _bilateralData.countries?.[code]
            : _bilateralData.regions?.[code];
        return source?.[element]?.total || [];
    }

    function getBilateralPartnerItems(code, element, partnerName, geoLevel = 'country') {
        if (!_bilateralData) return [];
        const source = geoLevel === 'country'
            ? _bilateralData.countries?.[code]
            : _bilateralData.regions?.[code];
        return source?.[element]?.partnerItems?.[partnerName] || [];
    }

    function getBilateralItemPartners(code, element, itemName, geoLevel = 'country') {
        if (!_bilateralData) return {};
        const source = geoLevel === 'country'
            ? _bilateralData.countries?.[code]
            : _bilateralData.regions?.[code];
        return source?.[element]?.itemPartners?.[itemName] || {};
    }

    function getBilateralYears() {
        return _bilateralData?.years || [];
    }

    /**
     * Get the effective year range for the current category by scanning actual data.
     * Returns [firstYearWithData, lastYearWithData] based on non-null values
     * across all countries for the given dataField (defaults to 'production').
     */
    function getEffectiveYearRange(dataField) {
        const data = _activeData();
        if (!data || !data.years || data.years.length === 0) return null;

        const years = data.years;
        const countries = data.countries;
        if (!countries) return [years[0], years[years.length - 1]];

        const field = dataField || 'production';

        let firstYear = Infinity;
        let lastYear = -Infinity;

        for (const code of Object.keys(countries)) {
            const entity = countries[code];
            const series = entity?.totals?.[field];
            if (!Array.isArray(series)) continue;

            for (let i = 0; i < series.length && i < years.length; i++) {
                if (series[i] != null && series[i] !== 0) {
                    if (years[i] < firstYear) firstYear = years[i];
                    break;
                }
            }
            for (let i = series.length - 1; i >= 0; i--) {
                if (i < years.length && series[i] != null && series[i] !== 0) {
                    if (years[i] > lastYear) lastYear = years[i];
                    break;
                }
            }
        }

        if (firstYear === Infinity || lastYear === -Infinity) {
            return [years[0], years[years.length - 1]];
        }
        return [firstYear, lastYear];
    }

    return {
        init,
        loadCategory,
        loadSubnational,
        loadBilateral,
        getMetadata,
        getGeo,
        getTopo,
        getYears,
        getEffectiveYearRange,
        getValue,
        getTimeSeries,
        getOriginalTimeSeries,
        getObservationPoints,
        getRanking,
        getRankingGaps,
        getAggregateCount,
        getNoDataInfo,
        incluidoTexto,
        getTradeBases,
        getTradeBase,
        getTradeBaseDefault,
        getTradeBaseLabel,
        setTradeBase,
        getItemRanking,
        getItemRankingInMode,
        getPctTotalGaps,
        getItemTimeSeries,
        getOriginalItemTimeSeries,
        getItemNames,
        getTopItems,
        getCategoryBreakdown,
        getCategories,
        getCountryCodes,
        getCountryName,
        getDatasetMetadata,
        yearIndex,
        getSubnationalValue,
        getEstShare,
        hasEstimateField,
        getSubnationalTimeSeries,
        getOriginalSubnationalTimeSeries,
        getSubnationalRanking,
        getSubnationalGeo,
        getSubnationalTopo,
        getSubnationalObject: () => _subTopo?.objects?.[_subCat] || null,
        ensureSubnationalItem,
        getSubnationalData,
        isSubnationalLoaded,
        getAdmin1Names,
        getSubnationalCountries,
        hasSubnationalData,
        getSubnationalTopItems,
        isBilateralLoaded,
        getBilateralData,
        getBilateralPartners,
        getBilateralItems,
        getBilateralTotal,
        getBilateralPartnerItems,
        getBilateralItemPartners,
        getBilateralYears,
        loadProcedencia,
        getProcedenciaSync,
        procedenciaCelda,
        getProcedenciaCodigos,
        landuseFieldFromItemName: _landuseFieldFromItemName,
    };
})();

export default DataLoader;





