/* utils.js — Formatters, color scales, constants */
import { t, tt, EN, LOCALE } from './i18n.js';

/* ═══════════════════════════════════════════════
   Country metadata
   ═══════════════════════════════════════════════ */
export const COUNTRIES = {
    ARG: { name: 'Argentina', region: 'southern_cone' },
    BOL: { name: 'Bolivia', region: 'andean' },
    BRA: { name: 'Brasil', region: 'brazil' },
    CHL: { name: 'Chile', region: 'southern_cone' },
    COL: { name: 'Colombia', region: 'andean' },
    CRI: { name: 'Costa Rica', region: 'central_caribbean' },
    CUB: { name: 'Cuba', region: 'central_caribbean' },
    DOM: { name: 'Rep. Dominicana', region: 'central_caribbean' },
    ECU: { name: 'Ecuador', region: 'andean' },
    SLV: { name: 'El Salvador', region: 'central_caribbean' },
    GTM: { name: 'Guatemala', region: 'central_caribbean' },
    HTI: { name: 'Haití', region: 'central_caribbean' },
    HND: { name: 'Honduras', region: 'central_caribbean' },
    MEX: { name: 'México', region: 'mexico' },
    NIC: { name: 'Nicaragua', region: 'central_caribbean' },
    PAN: { name: 'Panamá', region: 'central_caribbean' },
    PRY: { name: 'Paraguay', region: 'southern_cone' },
    PER: { name: 'Perú', region: 'andean' },
    PRI: { name: 'Puerto Rico', region: 'central_caribbean' },
    URY: { name: 'Uruguay', region: 'southern_cone' },
    VEN: { name: 'Venezuela', region: 'andean' },
};

export const REGIONS = {
    mexico: { label: 'México', countries: ['MEX'] },
    central_caribbean: { label: 'Centroamérica y Caribe', countries: ['GTM','SLV','HND','NIC','CRI','PAN','CUB','DOM','HTI','PRI'] },
    andean: { label: 'Andina', countries: ['COL','VEN','ECU','PER','BOL'] },
    brazil: { label: 'Brasil', countries: ['BRA'] },
    southern_cone: { label: 'Cono Sur', countries: ['ARG','CHL','URY','PRY'] },
};

/* Inglés (i18n): los nombres de países y regiones se sustituyen UNA vez aquí, al cargar, y todas las vistas los
   reciben sin tocar nada. Ningún código usa estos nombres como clave (las claves son ISO3 e ids de región); los
   socios bilaterales vienen en inglés en los datos y se rotulan en partnerLabel. */
const _EN_COUNTRY = { BRA: 'Brazil', DOM: 'Dominican Republic', HTI: 'Haiti', MEX: 'Mexico', PAN: 'Panama', PER: 'Peru' };
const _EN_REGION = {
    mexico: 'Mexico', central_caribbean: 'Central America & Caribbean', andean: 'Andes',
    brazil: 'Brazil', southern_cone: 'Southern Cone',
};
if (EN) {
    for (const [iso, nm] of Object.entries(_EN_COUNTRY)) if (COUNTRIES[iso]) COUNTRIES[iso].name = nm;
    for (const [id, nm] of Object.entries(_EN_REGION)) if (REGIONS[id]) REGIONS[id].label = nm;
}

/* ═══════════════════════════════════════════════
   Paleta de fresco (2026-09-08, V7): la de la portada index.html.
   Regla de la casa: la paleta del interior es la de la portada. Las
   escalas de datos son la MISMA familia que el chrome —cal, ocre,
   sinopia apagada, sombra— pero no son tokens: son codificaciones
   de datos y se cambian solo con su leyenda (_legendValueAt).
   ═══════════════════════════════════════════════ */

// Sequential: cal → ocre → sinopia apagada → sombra (9 steps; L* 93 → 21,
// cada escalón ≥ 8 L*, así que ocho celdas de leyenda se separan a simple vista)
export const SEQ_COLORS = [
    // v2 (1-dic-2026): ocre moderno, docs/v2/DISENO.md. Nueve pasos de L* 94 a 19.
    '#f6ecd6', '#efd9a8', '#e6c07a', '#dca552',
    '#cd8636', '#b5682a', '#934b20', '#6c3216', '#43200e'
];

// Divergente: cielo (importa, cae) ↔ crema ↔ terracota (exporta, sube)
export const DIV_COLORS = [
    '#24525c', '#3f6e78', '#6f98a0', '#a9c4c6',
    '#efe6d4',
    '#e6bc84', '#d68f4c', '#b8602b', '#86391a'
];

// Categórica: ocho tonos de la casa, a 3:1 o más sobre crema; luego variantes
export const CAT_COLORS = [
    '#c0552e', // terracota
    '#d39a2c', // ocre
    '#3f6e78', // cielo
    '#7d8a5c', // salvia
    '#8c3a1d', // arcilla
    '#9a6fa0', // malva
    '#3d2a1b', // tabaco
    '#b98a3e', // mostaza
    '#5d8f86', // verdín
    '#d77a5b', // coral tostado
    '#4d5f2f', // oliva oscura
    '#6b5b49', // tierra gris
    '#2f4b6e', // añil
    '#a3472f', // óxido
    '#c7a55a', // paja
    '#7a4a63', // ciruela
    '#55706c', // pizarra verde
    '#9c7b52', // cuero
    '#b5532f', // teja
    '#46607a', // pizarra
];

// Treemap category colors (11 crop categories), same family
export const CATEGORY_COLORS = {
    'Beverages':        '#6B4A3A',
    'Cereals':          '#CFA95E',
    'Fibre Crops':      '#6E7F45',
    'Fruits':           '#93503A',
    'Legumes':          '#5E8C82',
    'Oilseeds':         '#B8794F',
    'Other':            '#9A968A',
    'Roots & Tubers':   '#7A6B8F',
    'Sugar Crops':      '#4F6E86',
    'Tobacco':          '#4E2C24',
    'Vegetables':       '#3F6E63',
};

/* «Sin dato»: la trama de puntos, no un beige plano que se confundía con el
   centro de la escala divergente. Cada SVG lleva su propio <pattern> porque una
   referencia a un patrón definido en un SVG oculto no siempre se pinta. */
export function ensureNoDataPattern(svgSel, id) {
    if (svgSel.select('#' + id).empty()) {
        const p = svgSel.insert('defs', ':first-child').append('pattern')
            .attr('id', id).attr('patternUnits', 'userSpaceOnUse')
            .attr('width', 6).attr('height', 6);
        p.append('rect').attr('width', 6).attr('height', 6).attr('fill', '#ece3d2');
        p.append('path').attr('d', 'M0 6L6 0').attr('stroke', 'rgba(107,91,73,.45)').attr('stroke-width', 1);
    }
    return `url(#${id})`;
}

/* ═══════════════════════════════════════════════
   Color scale builders
   ═══════════════════════════════════════════════ */

export function buildSequentialScale(domain) {
    return d3.scaleQuantize()
        .domain(domain)
        .range(SEQ_COLORS);
}

export function buildLogScale(domain) {
    const [min, max] = domain;
    const safeMin = min > 0 ? min : 1;
    return d3.scaleLog()
        .domain([safeMin, max])
        .range([SEQ_COLORS[0], SEQ_COLORS[SEQ_COLORS.length - 1]])
        .interpolate(d3.interpolateRgb)
        .clamp(true);
}

export function buildDivergingScale(domain) {
    const [min, max] = domain;
    const mid = (min + max) / 2;
    return d3.scaleDiverging()
        .domain([min, mid, max])
        .interpolator(d3.interpolateRgbBasis(DIV_COLORS));
}

/* ═══════════════════════════════════════════════
   Formatters
   ═══════════════════════════════════════════════ */

export function fmt(v, decimals = 0) {
    if (v == null || isNaN(v)) return '—';
    const abs = Math.abs(v);
    const n = (x, d = 1) => x.toLocaleString(LOCALE, { maximumFractionDigits: d });
    if (abs >= 1e9) return n(v / 1e9) + tt(' mil M', ' bn');
    if (abs >= 1e6) return n(v / 1e6) + ' M';
    if (abs >= 1e4) return n(v / 1e3, 0) + tt(' mil', ' k');
    if (decimals > 0) return v.toLocaleString(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return Math.round(v).toLocaleString(LOCALE);
}

export function fmtPct(v) {
    if (v == null || isNaN(v)) return '—';
    return v.toFixed(1) + '%';
}

export function fmtUnit(v, unit) {
    if (v == null || isNaN(v)) return '—';
    const unitNorm = String(unit || '').toLowerCase();
    if (unitNorm.includes('%')) return fmtPct(v);
    if (unitNorm.includes('índice') || unitNorm.includes('indice') || unitNorm === '0-2') {
        return Number(v).toFixed(2);
    }
    if (unitNorm === '0/1') return Number(v).toFixed(0);
    switch (unit) {
        case 'tonnes':
        case 'toneladas':
            return fmt(v) + ' t';
        case 'hectares':
        case 'hectáreas':
        case 'ha':
            return fmt(v) + ' ha';
        case 'GJ':
            return fmt(v) + ' GJ';
        case 'GJ/ha':
            return v.toFixed(2) + ' GJ/ha';
        case 't/ha':
        case 'tonnes_per_ha':
            return v.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' t/ha';
        case 'cabezas':
            return fmt(v) + tt(' cabezas', ' head');
        case 'UG':
            return fmt(v) + tt(' UG', ' LU');
        case '1000 ha':
            return fmt(v) + ' (1000 ha)';
        case 'km2':
        case 'km²':
            return fmt(v) + ' km²';
        case 'personas':
            return fmt(v) + tt(' pers.', ' people');
        case 'index100':
            return v.toFixed(1);
        case 'M horas/año':
            // The "M" here means "millones" — spelling it out short avoids the
            // ambiguous "M h/año" (read as megahour/year) that nobody parses.
            return fmt(v) + tt(' mill. h/año', ' million h/yr');
        case 'h/año':
        case 'horas/año':
            return fmt(v) + tt(' h/año', ' h/yr');
        default:
            return fmt(v);
    }
}

/* ═══════════════════════════════════════════════
   Smart axis ticks
   ═══════════════════════════════════════════════ */
const ITEM_LABEL_OVERRIDES = new Map([
    ['Maize (corn)', 'Maize'],
    ['Onions and shallots, dry (excluding dehydrated)', 'Onions'],
    ['Cantaloupes and other melons', 'Melons'],
    ['Plantains and cooking bananas', 'Plantains'],
    ['Raw cane or beet sugar (centrifugal only)', 'Raw sugar'],
    ['Groundnuts, excluding shelled', 'Groundnuts'],
    ['Natural rubber in primary forms', 'Rubber'],
    ['Seed cotton, unginned', 'Seed cotton'],
    ['Oil palm fruit', 'Oil palm'],
    ['Coffee, green', 'Coffee'],
    ['Cassava, fresh', 'Cassava'],
    ['Meat of chickens, fresh or chilled', 'Chicken meat'],
    ['Chillies and peppers, green (Capsicum spp. and Pimenta spp.)', 'Green peppers'],
    ['Agricultural land', 'Agricultural land'],
    ['Arable land', 'Arable land'],
    ['Permanent crops', 'Permanent crops'],
    ['Forest land', 'Forest land'],
    ['Other land', 'Other land'],
]);

/* Inglés: los usos del suelo vienen en español en los datos (landuse.json) y se rotulan aquí; el resto de
   productos conserva el nombre inglés de la base. */
const ITEM_LABEL_EN_LANDUSE = new Map([
    ['Tierra de cultivo', 'Cropland'], ['cropland', 'Cropland'],
    ['Pastos', 'Pasture'], ['pasture', 'Pasture'],
    ['Bosque', 'Forest'], ['forest', 'Forest'],
    ['Otra vegetación natural', 'Other natural vegetation'], ['other_natural', 'Other natural vegetation'],
    ['Urbano', 'Urban'], ['urban', 'Urban'],
    ['Resto', 'Rest'],
]);

// v2: rotulos en espanol (solo presentacion: el nombre del dato, su clave y su procedencia no cambian)
export const ITEM_LABEL_ES = new Map([
    ['Anise, badian, coriander, cumin, caraway, fennel and juniper berries, raw', 'Anís, badiana, cilantro, comino, alcaravea, hinojo y enebro'],
    ['Agave fibres, raw, n.e.c.', 'Fibras de agave'],
    ['Broad beans and horse beans, dry', 'Habas secas'],
    ['Figs', 'Higos'],
    ['Flax, raw or retted', 'Lino (fibra)'],
    ['Hempseed', 'Cañamones'],
    ['Hop cones', 'Lúpulo'],
    ['Other beans, green', 'Otras judías verdes'],
    ['Other fibre crops, raw, n.e.c.', 'Otras fibras'],
    ['Quinces', 'Membrillos'],
    ['True hemp, raw or retted', 'Cáñamo (fibra)'],
    ['Vanilla, raw', 'Vainilla'],
    ['Apples', 'Manzanas'],
    ['Asparagus', 'Espárragos'],
    ['Avocados', 'Aguacates'],
    ['Bananas', 'Bananos'],
    ['Barley', 'Cebada'],
    ['Beans, dry', 'Frijoles secos'],
    ['Cabbages', 'Coles'],
    ['Cantaloupes and other melons', 'Melones'],
    ['Carrots and turnips', 'Zanahorias y nabos'],
    ['Cassava, fresh', 'Yuca'],
    ['Cauliflowers and broccoli', 'Coliflor y brócoli'],
    ['Cherries', 'Cerezas'],
    ['Chillies and peppers, green (Capsicum spp. and Pimenta spp.)', 'Chiles y pimientos'],
    ['Cocoa beans', 'Cacao'],
    ['Coconuts, in shell', 'Cocos'],
    ['Coffee, green', 'Café'],
    ['Cucumbers and gherkins', 'Pepinos'],
    ['Edible roots and tubers with high starch or inulin content, n.e.c., fresh', 'Otras raíces y tubérculos'],
    ['Grapes', 'Uvas'],
    ['Green corn (maize)', 'Maíz tierno (choclo)'],
    ['Groundnuts, excluding shelled', 'Maní'],
    ['Kiwi fruit', 'Kiwi'],
    ['Lemons and limes', 'Limones y limas'],
    ['Linseed', 'Linaza'],
    ['Maize (corn)', 'Maíz'],
    ['Maize', 'Maíz'],
    ['Mangoes, guavas and mangosteens', 'Mangos y guayabas'],
    ['Maté leaves', 'Yerba mate'],
    ['Millet', 'Mijo'],
    ['Natural rubber in primary forms', 'Caucho natural'],
    ['Oats', 'Avena'],
    ['Oil palm fruit', 'Palma aceitera'],
    ['Onions and shallots, dry (excluding dehydrated)', 'Cebollas'],
    ['Onions and shallots, green', 'Cebolla de verdeo'],
    ['Oranges', 'Naranjas'],
    ['Other citrus fruit, n.e.c.', 'Otros cítricos'],
    ['Other fruits, n.e.c.', 'Otras frutas'],
    ['Other tropical fruits, n.e.c.', 'Otras frutas tropicales'],
    ['Other vegetables, fresh n.e.c.', 'Otras hortalizas'],
    ['Papayas', 'Papayas'],
    ['Peaches and nectarines', 'Duraznos'],
    ['Pears', 'Peras'],
    ['Pineapples', 'Piñas'],
    ['Plantains and cooking bananas', 'Plátanos'],
    ['Plums and sloes', 'Ciruelas'],
    ['Pomelos and grapefruits', 'Pomelos'],
    ['Potatoes', 'Papas'],
    ['Pumpkins, squash and gourds', 'Zapallos y calabazas'],
    ['Rape or colza seed', 'Colza'],
    ['Rice', 'Arroz'],
    ['Rye', 'Centeno'],
    ['Seed cotton, unginned', 'Algodón'],
    ['Sorghum', 'Sorgo'],
    ['Soya beans', 'Soja'],
    ['Sugar beet', 'Remolacha azucarera'],
    ['Sugar cane', 'Caña de azúcar'],
    ['Sunflower seed', 'Girasol'],
    ['Sweet potatoes', 'Batatas'],
    ['Tangerines, mandarins, clementines', 'Mandarinas'],
    ['Taro', 'Taro'],
    ['Tomatoes', 'Tomates'],
    ['Tung nuts', 'Tung'],
    ['Watermelons', 'Sandías'],
    ['Wheat', 'Trigo'],
    ['Yams', 'Ñames'],
    ['Yautia', 'Yautía'],
    ['Tobacco, unmanufactured', 'Tabaco'],
    ['Unmanufactured tobacco', 'Tabaco'],
    ['Raw cane or beet sugar (centrifugal only)', 'Azúcar en bruto'],
    ['Sisal', 'Sisal'],
    ['Jute', 'Yute'],
    ['Henequen', 'Henequén'],
    ['Brazil nuts, in shell', 'Castaña de Brasil'],
    ['Asses', 'Asnos'],
    ['Bees', 'Colmenas'],
    ['Buffaloes', 'Búfalos'],
    ['Camelids, other', 'Camélidos'],
    ['Cattle', 'Bovinos'],
    ['Cattle, dairy', 'Bovinos de leche'],
    ['Cattle, non-dairy', 'Bovinos de carne'],
    ['Chickens, broilers', 'Pollos de engorde'],
    ['Chickens, layers', 'Gallinas ponedoras'],
    ['Chickens', 'Gallinas y pollos'],
    ['Ducks', 'Patos'],
    ['Game', 'Caza'],
    ['Geese', 'Gansos'],
    ['Goats', 'Cabras'],
    ['Horses', 'Caballos'],
    ['Mules', 'Mulas'],
    ['Pigs', 'Cerdos'],
    ['Rabbits and hares', 'Conejos'],
    ['Rodents, other', 'Otros roedores'],
    ['Sheep', 'Ovejas'],
    ['Turkeys', 'Pavos'],
    ['Llamas', 'Llamas'],
    ['Bovine Meat', 'Carne de bovino'],
    ['Eggs', 'Huevos'],
    ['Milk - Excluding Butter', 'Leche'],
    ['Mutton & Goat Meat', 'Carne de ovino y caprino'],
    ['Pigmeat', 'Carne de cerdo'],
    ['Poultry Meat', 'Carne de ave'],
    ['Alpacas', 'Alpacas'],
    ['Agricultural land', 'Tierra agrícola'],
    ['Arable land', 'Tierra arable'],
    ['Permanent crops', 'Cultivos permanentes'],
    ['Forest land', 'Bosques'],
    ['Other land', 'Otros usos'],
    ['cropland', 'Tierra de cultivo'],
    ['pasture', 'Pastos'],
    ['forest', 'Bosque'],
    ['other_natural', 'Otra vegetación natural'],
    ['urban', 'Urbano'],
    // Productos de comercio directo, bilateral y ganaderia que faltaban (1-dic-2026, lista sacada de data/*.json)
    ['Abaca, manila hemp, raw', 'Abacá (cáñamo de Manila)'],
    ['Almonds, in shell', 'Almendras con cáscara'],
    ['Animal or vegetable fats and oils and their fractions, chemically modified, except those hydrogenated, inter-esterified, re-esterified or elaidinized; inedible mixtures or preparations of animal or vegetable fats or oils', 'Grasas y aceites modificados (no comestibles)'],
    ['Apple juice', 'Jugo de manzana'],
    ['Beer of barley, malted', 'Cerveza de cebada'],
    ['Beet pulp', 'Pulpa de remolacha'],
    ['Blueberries', 'Arándanos azules'],
    ['Bosque', 'Bosque'],
    ['Bran of cereals n.e.c.', 'Salvado de otros cereales'],
    ['Bran of maize', 'Salvado de maíz'],
    ['Bran of pulses', 'Salvado de legumbres'],
    ['Bran of wheat', 'Salvado de trigo'],
    ['Brazil nuts, shelled', 'Castaña de Brasil sin cáscara'],
    ['Breakfast cereals', 'Cereales de desayuno'],
    ['Brewing or distilling dregs and waste', 'Residuos de cervecería y destilería'],
    ['Butter of cow milk', 'Mantequilla'],
    ['Cake of  linseed', 'Torta de linaza'],
    ['Cake of  soya beans', 'Torta de soja'],
    ['Cake of cottonseed', 'Torta de algodón'],
    ['Cake of groundnuts', 'Torta de maní'],
    ['Cake of palm kernel', 'Torta de palmiste'],
    ['Cake of sunflower seed', 'Torta de girasol'],
    ['Canary seed', 'Alpiste'],
    ['Cashew nuts, in shell', 'Anacardos con cáscara'],
    ['Cassava, dry', 'Yuca seca'],
    ['Castor oil seeds', 'Semillas de ricino'],
    ['Cereal preparations', 'Preparados de cereales'],
    ['Cereal straw, husks, unprepared, ground, pressed, or in the form of pellets', 'Paja y cascarilla de cereales'],
    ['Cereals n.e.c.', 'Otros cereales'],
    ['Cheese from whole cow milk', 'Queso de vaca'],
    ['Chestnuts, in shell', 'Castañas con cáscara'],
    ['Chick peas, dry', 'Garbanzos secos'],
    ['Chillies and peppers, dry (Capsicum spp., Pimenta spp.), raw', 'Chiles y pimientos secos'],
    ['Chocolate products nes', 'Productos de chocolate'],
    ['Cigarettes', 'Cigarrillos'],
    ['Cigars and cheroots', 'Puros'],
    ['Cocoa butter, fat and oil', 'Manteca de cacao'],
    ['Cocoa paste not defatted', 'Pasta de cacao'],
    ['Coconut oil', 'Aceite de coco'],
    ['Coconuts, desiccated', 'Coco deshidratado'],
    ['Coffee extracts', 'Extractos de café'],
    ['Coffee substitutes', 'Sucedáneos del café'],
    ['Coffee, decaffeinated or roasted', 'Café tostado o descafeinado'],
    ['Cotton lint, ginned', 'Fibra de algodón'],
    ['Cotton linters', 'Línteres de algodón'],
    ['Cotton seed', 'Semilla de algodón'],
    ['Cotton waste', 'Desperdicios de algodón'],
    ['Cottonseed oil', 'Aceite de algodón'],
    ['Cranberries', 'Arándanos rojos'],
    ['Dog or cat food, put up for retail sale', 'Alimento para perros y gatos'],
    ['Edible offal of cattle, fresh, chilled or frozen', 'Despojos de bovino'],
    ['Edible offal of pigs, fresh, chilled or frozen', 'Despojos de cerdo'],
    ['Eggplants (aubergines)', 'Berenjenas'],
    ['Fat of pigs', 'Grasa de cerdo'],
    ['Fat preparations n.e.c.', 'Otros preparados grasos'],
    ['Feed, other concentrates nes', 'Otros piensos concentrados'],
    ['Flour of maize', 'Harina de maíz'],
    ['Flours and meals of oil seeds or oleaginous fruits, except those of mustard', 'Harinas de oleaginosas'],
    ['Food preparations n.e.c.', 'Otros preparados alimenticios'],
    ['Food wastes', 'Desperdicios de alimentos'],
    ['Fruit prepared n.e.c.', 'Otras frutas preparadas'],
    ['Glucose and dextrose', 'Glucosa y dextrosa'],
    ['Gluten feed and meal', 'Pienso y harina de gluten'],
    ['Grapefruit juice, concentrated', 'Jugo de pomelo concentrado'],
    ['Green garlic', 'Ajo tierno'],
    ['Groundnuts, shelled', 'Maní sin cáscara'],
    ['Hides, wet-salted of cattle', 'Cueros de bovino salados'],
    ['Husked rice', 'Arroz descascarillado'],
    ['Ice and snow', 'Hielo y nieve'],
    ['Industrial monocarboxylic fatty acids; acid oils from refining', 'Ácidos grasos industriales'],
    ['Infant food', 'Alimentos infantiles'],
    ['Juice of fruits n.e.c.', 'Otros jugos de fruta'],
    ['Juice of pineapples, concentrated', 'Jugo de piña concentrado'],
    ['Jute, raw or retted', 'Yute en bruto'],
    ['Lactose', 'Lactosa'],
    ['Lentils, dry', 'Lentejas secas'],
    ['Lettuce and chicory', 'Lechuga y achicoria'],
    ['Malt, whether or not roasted', 'Malta'],
    ['Meat meal', 'Harina de carne'],
    ['Meat of cattle boneless, fresh or chilled', 'Carne de vacuno sin hueso'],
    ['Meat of cattle with the bone, fresh or chilled', 'Carne de vacuno con hueso'],
    ['Meat of chickens, fresh or chilled', 'Carne de pollo'],
    ['Meat of pig boneless, fresh or chilled', 'Carne de cerdo sin hueso'],
    ['Meat of pig with the bone, fresh or chilled', 'Carne de cerdo con hueso'],
    ['Meat of sheep, fresh or chilled', 'Carne de ovino'],
    ['Mixes and doughs for the preparation of bakers\' wares', 'Mezclas y masas de panadería'],
    ['Molasses', 'Melaza'],
    ['Mustard seed', 'Semilla de mostaza'],
    ['Natural honey', 'Miel'],
    ['Natural rubber in other forms', 'Caucho natural (otras formas)'],
    ['Nutmeg, mace, cardamoms, raw', 'Nuez moscada y cardamomo'],
    ['Oats, rolled', 'Copos de avena'],
    ['Oil of palm kernel', 'Aceite de palmiste'],
    ['Olive oil', 'Aceite de oliva'],
    ['Olives', 'Aceitunas'],
    ['Olives preserved', 'Aceitunas en conserva'],
    ['Orange juice', 'Jugo de naranja'],
    ['Orange juice, concentrated', 'Jugo de naranja concentrado'],
    ['Other berries and fruits of the genus vaccinium n.e.c.', 'Otras bayas (Vaccinium)'],
    ['Other fructose and syrup', 'Otra fructosa y jarabes'],
    ['Other manufactured tobacco and manufactured tobacco substitutes; "homogenized" or "reconstituted" tobacco; tobacco extracts and essences', 'Otros productos de tabaco'],
    ['Other non-alcoholic caloric beverages', 'Otras bebidas sin alcohol'],
    ['Other oil of vegetable origin, crude n.e.c.', 'Otros aceites vegetales en bruto'],
    ['Other oil seeds, n.e.c.', 'Otras oleaginosas'],
    ['Otra vegetación natural', 'Otra vegetación natural'],
    ['Palm kernels', 'Palmiste'],
    ['Palm oil', 'Aceite de palma'],
    ['Paste of tomatoes', 'Pasta de tomate'],
    ['Pastos', 'Pastos'],
    ['Pastry', 'Pastelería'],
    ['Peas, dry', 'Arvejas secas'],
    ['Peas, green', 'Arvejas verdes'],
    ['Pepper (Piper spp.), raw', 'Pimienta'],
    ['Pig fat, rendered', 'Manteca de cerdo'],
    ['Pineapple juice', 'Jugo de piña'],
    ['Pineapples, otherwise prepared or preserved', 'Piña en conserva'],
    ['Potatoes, frozen', 'Papas congeladas'],
    ['Processed cheese', 'Queso procesado'],
    ['Pulp, waste of fruit for feed', 'Pulpa de fruta para pienso'],
    ['Quinoa', 'Quinua'],
    ['Rapeseed or canola oil, crude', 'Aceite de colza en bruto'],
    ['Raw milk of cattle', 'Leche cruda de vaca'],
    ['Refined sugar', 'Azúcar refinado'],
    ['Rice, broken', 'Arroz partido'],
    ['Rice, milled', 'Arroz elaborado'],
    ['Rice, paddy (rice milled equivalent)', 'Arroz (equiv. elaborado)'],
    ['Sesame seed', 'Sésamo'],
    ['Shorn wool, greasy, including fleece-washed shorn wool', 'Lana sucia'],
    ['Sisal, raw', 'Sisal en bruto'],
    ['Skim milk and whey powder', 'Leche desnatada y suero en polvo'],
    ['Skim milk of cows', 'Leche desnatada'],
    ['Skins, wet-salted of calves', 'Pieles de ternero saladas'],
    ['Soya bean oil', 'Aceite de soja'],
    ['Starch of cassava', 'Almidón de yuca'],
    ['Sugar and syrups n.e.c.', 'Otros azúcares y jarabes'],
    ['Sugar confectionery', 'Confitería de azúcar'],
    ['Sunflower-seed oil, crude', 'Aceite de girasol en bruto'],
    ['Swine / pigs', 'Cerdos'],
    ['Tallow', 'Sebo'],
    ['Tea leaves', 'Té'],
    ['Tierra de cultivo', 'Tierra de cultivo'],
    ['Uncooked pasta, not stuffed or otherwise prepared', 'Pasta seca'],
    ['Undenatured ethyl alcohol of an alcoholic strength by volume of less than 80% vol; spirits, liqueurs and other spirituous beverages', 'Aguardientes y licores'],
    ['Urbano', 'Urbano'],
    ['Vegetable products for feed n.e.c.', 'Otros vegetales para pienso'],
    ['Vegetable products, fresh or dry n.e.c.', 'Otros productos vegetales'],
    ['Vegetables frozen', 'Hortalizas congeladas'],
    ['Vegetables preserved nes (o/t vinegar)', 'Hortalizas en conserva'],
    ['Walnuts, in shell', 'Nueces con cáscara'],
    ['Wheat and meslin flour', 'Harina de trigo'],
    ['Whole milk powder', 'Leche entera en polvo'],
    ['Whole milk, condensed', 'Leche condensada'],
    ['Whole milk, evaporated', 'Leche evaporada'],
    ['Wine', 'Vino'],
    ['beef and veal preparations nes', 'Preparados de carne de vacuno'],
]);


/* Socios comerciales (bilateral): rotulo en espanol; el nombre del dato no cambia. Si un socio no esta aqui
   ni en COUNTRIES, sale tal cual. */
export const PARTNER_LABEL_ES = new Map([
    ['Afghanistan', 'Afganistán'],
    ['Algeria', 'Argelia'],
    ['Angola', 'Angola'],
    ['Antigua and Barbuda', 'Antigua y Barbuda'],
    ['Argentina', 'Argentina'],
    ['Australia', 'Australia'],
    ['Austria', 'Austria'],
    ['Bahamas', 'Bahamas'],
    ['Bangladesh', 'Bangladés'],
    ['Barbados', 'Barbados'],
    ['Belgium-Luxembourg', 'Bélgica-Luxemburgo'],
    ['Belize', 'Belice'],
    ['Benin', 'Benín'],
    ['Bolivia (Plurinational State of)', 'Bolivia'],
    ['Brazil', 'Brasil'],
    ['Bulgaria', 'Bulgaria'],
    ['Burkina Faso', 'Burkina Faso'],
    ['Burundi', 'Burundi'],
    ['Cameroon', 'Camerún'],
    ['Canada', 'Canadá'],
    ['Chad', 'Chad'],
    ['Chile', 'Chile'],
    ['China, Hong Kong SAR', 'Hong Kong'],
    ['China, Macao SAR', 'Macao'],
    ['China, Taiwan Province of', 'Taiwán'],
    ['China, mainland', 'China'],
    ['Colombia', 'Colombia'],
    ['Congo', 'Congo'],
    ['Costa Rica', 'Costa Rica'],
    ['Cuba', 'Cuba'],
    ['Cyprus', 'Chipre'],
    ['Czechia', 'Chequia'],
    ['Czechoslovakia', 'Checoslovaquia'],
    ['Côte d\'Ivoire', 'Costa de Marfil'],
    ['Democratic People\'s Republic of Korea', 'Corea del Norte'],
    ['Denmark', 'Dinamarca'],
    ['Djibouti', 'Yibuti'],
    ['Dominica', 'Dominica'],
    ['Dominican Republic', 'Rep. Dominicana'],
    ['Ecuador', 'Ecuador'],
    ['Egypt', 'Egipto'],
    ['El Salvador', 'El Salvador'],
    ['Ethiopia', 'Etiopía'],
    ['Finland', 'Finlandia'],
    ['France', 'Francia'],
    ['Gambia', 'Gambia'],
    ['Germany', 'Alemania'],
    ['Ghana', 'Ghana'],
    ['Greece', 'Grecia'],
    ['Grenada', 'Granada'],
    ['Guadeloupe', 'Guadalupe'],
    ['Guatemala', 'Guatemala'],
    ['Guinea', 'Guinea'],
    ['Guinea-Bissau', 'Guinea-Bisáu'],
    ['Guyana', 'Guyana'],
    ['Haiti', 'Haití'],
    ['Honduras', 'Honduras'],
    ['Hungary', 'Hungría'],
    ['Iceland', 'Islandia'],
    ['India', 'India'],
    ['Indonesia', 'Indonesia'],
    ['Iran (Islamic Republic of)', 'Irán'],
    ['Iraq', 'Irak'],
    ['Ireland', 'Irlanda'],
    ['Israel', 'Israel'],
    ['Italy', 'Italia'],
    ['Jamaica', 'Jamaica'],
    ['Japan', 'Japón'],
    ['Jordan', 'Jordania'],
    ['Kenya', 'Kenia'],
    ['Kuwait', 'Kuwait'],
    ['Kyrgyzstan', 'Kirguistán'],
    ['Latvia', 'Letonia'],
    ['Lebanon', 'Líbano'],
    ['Liberia', 'Liberia'],
    ['Libya', 'Libia'],
    ['Lithuania', 'Lituania'],
    ['Malaysia', 'Malasia'],
    ['Mali', 'Malí'],
    ['Malta', 'Malta'],
    ['Martinique', 'Martinica'],
    ['Mauritania', 'Mauritania'],
    ['Mauritius', 'Mauricio'],
    ['Mexico', 'México'],
    ['Monaco', 'Mónaco'],
    ['Morocco', 'Marruecos'],
    ['Mozambique', 'Mozambique'],
    ['Myanmar', 'Birmania'],
    ['Netherlands (Kingdom of the)', 'Países Bajos'],
    ['New Caledonia', 'Nueva Caledonia'],
    ['New Zealand', 'Nueva Zelanda'],
    ['Nicaragua', 'Nicaragua'],
    ['Niger', 'Níger'],
    ['Nigeria', 'Nigeria'],
    ['Norway', 'Noruega'],
    ['Oman', 'Omán'],
    ['Pakistan', 'Pakistán'],
    ['Panama', 'Panamá'],
    ['Paraguay', 'Paraguay'],
    ['Peru', 'Perú'],
    ['Philippines', 'Filipinas'],
    ['Poland', 'Polonia'],
    ['Portugal', 'Portugal'],
    ['Puerto Rico', 'Puerto Rico'],
    ['Qatar', 'Catar'],
    ['Republic of Korea', 'Corea del Sur'],
    ['Rest of World (residual)', 'Resto del mundo (residual)'],
    ['Romania', 'Rumanía'],
    ['Russian Federation', 'Rusia'],
    ['Saint Kitts and Nevis', 'San Cristóbal y Nieves'],
    ['Saint Lucia', 'Santa Lucía'],
    ['Samoa', 'Samoa'],
    ['Sao Tome and Principe', 'Santo Tomé y Príncipe'],
    ['Saudi Arabia', 'Arabia Saudí'],
    ['Senegal', 'Senegal'],
    ['Serbia and Montenegro', 'Serbia y Montenegro'],
    ['Sierra Leone', 'Sierra Leona'],
    ['Singapore', 'Singapur'],
    ['Slovakia', 'Eslovaquia'],
    ['South Africa', 'Sudáfrica'],
    ['Spain', 'España'],
    ['Sri Lanka', 'Sri Lanka'],
    ['Suriname', 'Surinam'],
    ['Sweden', 'Suecia'],
    ['Switzerland', 'Suiza'],
    ['Syrian Arab Republic', 'Siria'],
    ['Thailand', 'Tailandia'],
    ['Togo', 'Togo'],
    ['Trinidad and Tobago', 'Trinidad y Tobago'],
    ['Tunisia', 'Túnez'],
    ['Türkiye', 'Turquía'],
    ['USSR', 'URSS'],
    ['Uganda', 'Uganda'],
    ['Ukraine', 'Ucrania'],
    ['United Arab Emirates', 'Emiratos Árabes Unidos'],
    ['United Kingdom of Great Britain and Northern Ireland', 'Reino Unido'],
    ['United States of America', 'Estados Unidos'],
    ['Uruguay', 'Uruguay'],
    ['Uzbekistan', 'Uzbekistán'],
    ['Vanuatu', 'Vanuatu'],
    ['Venezuela (Bolivarian Republic of)', 'Venezuela'],
    ['Viet Nam', 'Vietnam'],
    ['Yemen', 'Yemen'],
    ['Yugoslav SFR', 'Yugoslavia'],
    ['Zambia', 'Zambia'],
    ['Zimbabwe', 'Zimbabue'],
]);

const _COUNTRY_BY_EN = new Map(Object.values(COUNTRIES).map(c => [c.name, c.name]));

/* Inglés: el nombre original de la base; solo se acortan los oficiales largos o con paréntesis (como hace el
   español con PARTNER_LABEL_ES). El resto sale tal cual. */
const PARTNER_LABEL_EN = new Map([
    ['Bolivia (Plurinational State of)', 'Bolivia'],
    ['Venezuela (Bolivarian Republic of)', 'Venezuela'],
    ['Netherlands (Kingdom of the)', 'Netherlands'],
    ['Iran (Islamic Republic of)', 'Iran'],
    ['China, Hong Kong SAR', 'Hong Kong'],
    ['China, Macao SAR', 'Macao'],
    ['China, Taiwan Province of', 'Taiwan'],
    ['China, mainland', 'China'],
    ['Democratic People\'s Republic of Korea', 'North Korea'],
    ['Republic of Korea', 'South Korea'],
    ['Russian Federation', 'Russia'],
    ['United Kingdom of Great Britain and Northern Ireland', 'United Kingdom'],
    ['United States of America', 'United States'],
    ['Syrian Arab Republic', 'Syria'],
]);

export function partnerLabel(name = '') {
    const text = String(name || '').trim();
    if (!text) return text;
    if (EN) return PARTNER_LABEL_EN.get(text) || text;
    if (PARTNER_LABEL_ES.has(text)) return PARTNER_LABEL_ES.get(text);
    if (_COUNTRY_BY_EN.has(text)) return _COUNTRY_BY_EN.get(text);
    return text;
}

export function shortItemLabel(name = '') {
    const text = String(name || '').trim();
    if (!text) return text;
    if (EN && ITEM_LABEL_EN_LANDUSE.has(text)) return ITEM_LABEL_EN_LANDUSE.get(text);
    if (!EN && ITEM_LABEL_ES.has(text)) return ITEM_LABEL_ES.get(text);
    if (ITEM_LABEL_OVERRIDES.has(text)) return ITEM_LABEL_OVERRIDES.get(text);
    if (/^Onions and shallots/i.test(text)) return 'Onions';
    if (/^Raw cane or beet sugar/i.test(text)) return 'Raw sugar';
    if (/^Cantaloupes/i.test(text)) return 'Melons';
    if (/^Groundnuts/i.test(text)) return 'Groundnuts';
    if (/^Natural rubber/i.test(text)) return 'Rubber';
    if (/^Chillies and peppers/i.test(text)) return 'Green peppers';
    if (/^Meat of chickens/i.test(text)) return 'Chicken meat';
    const withoutParen = text.replace(/\s*\([^)]*\)/g, '').trim();
    return withoutParen || text;
}

export function shortEntityLabel(name = '') {
    const text = String(name || '').trim();
    if (!text) return text;
    if (/Centroam/i.test(text) || /Central America/i.test(text)) return t('Centro y Caribe');
    if (/^Latin America$/i.test(text)) return t('América Latina');
    return text;
}

export function smartXTicks(domain, pixelWidth) {
    const [raw0, raw1] = domain;
    const y0 = Math.ceil(raw0);
    const y1 = Math.floor(raw1);
    const span = y1 - y0;
    if (!Number.isFinite(span) || span <= 0) return [y0].filter(Number.isFinite);

    const maxTicks = Math.max(3, Math.floor(pixelWidth / 60));

    const steps = [1, 2, 5, 10, 20, 25, 50, 100];
    let step = steps.find(s => Math.ceil(span / s) <= maxTicks) || 100;

    const first = Math.ceil(y0 / step) * step;
    const interior = [];
    for (let y = first; y < y1; y += step) {
        if (y !== y0) interior.push(y);
    }

    const x = d3.scaleLinear().domain([y0, y1]).range([0, pixelWidth]);
    const minEndpointGap = 42;
    const filteredInterior = interior.filter(y =>
        x(y) - x(y0) >= minEndpointGap &&
        x(y1) - x(y) >= minEndpointGap
    );

    return Array.from(new Set([y0, ...filteredInterior, y1])).sort((a, b) => a - b);
}

/* ═══════════════════════════════════════════════
   Sidebar icons — bold, simple SVG paths designed to read clearly at 24-38px.
   All use viewBox 0 0 24 24 and `currentColor` so they inherit sidebar styles.
   ═══════════════════════════════════════════════ */
const OLD_CATEGORY_ICONS = {
    /* Wheat ear — central stalk with paired grains */
    agriculture: `
        <path d="M5.2 19.2h13.6" stroke="currentColor" stroke-width="1.15"/>
        <path d="M12 19V5.2" stroke="currentColor" stroke-width="1.2"/>
        <path d="M12 8.2c-1.9-.1-3.5-.9-4.7-2.5 2.1-.2 3.8.6 4.7 2.5z" stroke="currentColor" stroke-width="1.15"/>
        <path d="M12 11.2c2-.1 3.6-.9 4.8-2.6-2.2-.2-3.9.7-4.8 2.6z" stroke="currentColor" stroke-width="1.15"/>
        <path d="M8 19c.5-3.2 1.8-5.4 4-6.7 2.2 1.3 3.5 3.5 4 6.7" stroke="currentColor" stroke-width="1.15"/>
        <path d="M8.3 16.5h7.4" stroke="currentColor" stroke-width="1"/>`,

    /* Trade — globe with bidirectional arrow flow */
    trade: `
        <circle cx="12" cy="12" r="8.1" stroke="currentColor" stroke-width="1.15"/>
        <path d="M4 12h16M12 4c2 2.3 3 5 3 8s-1 5.7-3 8M12 4c-2 2.3-3 5-3 8s1 5.7 3 8" stroke="currentColor" stroke-width="1"/>
        <path d="M6.3 8.1c2.4-2 5.5-2.8 8.4-2M17.7 15.9c-2.4 2-5.5 2.8-8.4 2" stroke="currentColor" stroke-width="1.1"/>
        <path d="M6.4 8.1H4.6V6.3M17.6 15.9h1.8v1.8" stroke="currentColor" stroke-width="1.1"/>`,

    /* Landuse — divided land parcels (grid of plots, hierarchy of fill) */
    landuse: `
        <path d="M4.8 7.1 9.6 5l4.8 2.1 4.8-2.1v12l-4.8 2.1-4.8-2.1-4.8 2.1v-12z" stroke="currentColor" stroke-width="1.15"/>
        <path d="M9.6 5v12M14.4 7.1v12M4.8 11l4.8-2.1 4.8 2.1 4.8-2.1" stroke="currentColor" stroke-width="1"/>
        <path d="M6.5 15.6l2.1-.9M11.2 13.8l2.2.9M16 14.7l1.9-.8" stroke="currentColor" stroke-width=".95"/>`,

    /* Livestock — cow head silhouette with horns, eyes, snout */
    livestock: `
        <path d="M7.3 10.1c0-2.8 1.9-4.8 4.7-4.8s4.7 2 4.7 4.8v3.2c0 3-1.9 5.4-4.7 5.4s-4.7-2.4-4.7-5.4v-3.2z" stroke="currentColor" stroke-width="1.15"/>
        <path d="M7.5 9c-2.2-.7-3.2-2.1-3.1-4.2M16.5 9c2.2-.7 3.2-2.1 3.1-4.2" stroke="currentColor" stroke-width="1.1"/>
        <path d="M9.4 14.7c1.6.8 3.6.8 5.2 0M10 11.1h.1M14 11.1h.1" stroke="currentColor" stroke-width="1.1"/>
        <path d="M10.5 17.5v1.8M13.5 17.5v1.8" stroke="currentColor" stroke-width="1"/>`,

    /* Labor — farm worker silhouette holding a hoe */
    labor: `
        <path d="M4.8 19.2h14.4" stroke="currentColor" stroke-width="1.15"/>
        <circle cx="9.4" cy="6.4" r="1.4" stroke="currentColor" stroke-width="1.1"/>
        <path d="M9.7 8l2.2 3.1 2.5 1.1" stroke="currentColor" stroke-width="1.15"/>
        <path d="M10.8 10.4 8.7 13l-2.3 1.1M11.9 11.1l-1.2 3.3 1.2 3.1M8.7 13l-1 4.1" stroke="currentColor" stroke-width="1.15"/>
        <path d="M15.8 6.1l-1.6 11.1M14.9 6.2h3.1" stroke="currentColor" stroke-width="1.05"/>
        <path d="M6.1 17.2c3.1-.9 6.1-.9 9.2 0" stroke="currentColor" stroke-width="1"/>`,

    /* Socioeconomic inequality — Lorenz curve and reform threshold */
    socioeconomic: `
        <path d="M4.5 19.2h15M5 19V4.8" stroke="currentColor" stroke-width="1.15"/>
        <path d="M6.6 17.2 17.7 6.1" stroke="currentColor" stroke-width=".9" opacity=".65"/>
        <path d="M6.6 17.2c2.8-.2 5.1-1.1 6.8-2.7 1.6-1.5 2.8-3.9 3.7-7.1" stroke="currentColor" stroke-width="1.25"/>
        <path d="M14.2 5.4h4.1v4.1" stroke="currentColor" stroke-width="1.05"/>
        <path d="M8 12.8h2.4M8 9.9h4.9M8 7h3.2" stroke="currentColor" stroke-width="1"/>`,
};

/* ═══════════════════════════════════════════════
   View definitions
   ═══════════════════════════════════════════════ */
export const CATEGORY_ICONS = {
    landuse: `
        <path d="M4.2 6.6 9.4 4.4l5.2 2.2 5.2-2.2v13.3l-5.2 2.2-5.2-2.2-5.2 2.2V6.6z" stroke="currentColor" stroke-width="1.65"/>
        <path d="M9.4 4.4v13.3M14.6 6.6v13.3" stroke="currentColor" stroke-width="1.45"/>
        <path d="M5.9 10.1c1.5-.7 2.7-.7 4.1 0 1.5.7 2.7.7 4.1 0 1.4-.7 2.6-.7 4 0" stroke="currentColor" stroke-width="1.25"/>
        <path d="M5.9 14.4c1.5-.7 2.7-.7 4.1 0 1.5.7 2.7.7 4.1 0 1.4-.7 2.6-.7 4 0" stroke="currentColor" stroke-width="1.25"/>`,

    agriculture: `
        <path d="M12 21V5" stroke="currentColor" stroke-width="1.8"/>
        <path d="M12 8.5c-2.6 0-4.7-1.5-5.8-4 2.9-.1 5 1.4 5.8 4z" stroke="currentColor" stroke-width="1.55"/>
        <path d="M12 12c2.7-.1 4.8-1.6 6-4.1-3-.1-5.2 1.4-6 4.1z" stroke="currentColor" stroke-width="1.55"/>
        <path d="M12 15.4c-2.6 0-4.6-1.4-5.9-3.9 2.9-.1 5.1 1.3 5.9 3.9z" stroke="currentColor" stroke-width="1.55"/>
        <path d="M12 18.7c2.5-.1 4.4-1.4 5.7-3.7-2.8-.1-4.9 1.2-5.7 3.7z" stroke="currentColor" stroke-width="1.55"/>`,

    livestock: `
        <path d="M7.2 9.4c0-2.7 1.9-4.7 4.8-4.7s4.8 2 4.8 4.7v4.1c0 3.2-2 5.7-4.8 5.7s-4.8-2.5-4.8-5.7V9.4z" stroke="currentColor" stroke-width="1.8"/>
        <path d="M7.7 8.2C5.4 7.6 4.1 6 4 3.8M16.3 8.2c2.3-.6 3.6-2.2 3.7-4.4" stroke="currentColor" stroke-width="1.65"/>
        <path d="M10 12h.01M14 12h.01M10.2 15.8c1.1.7 2.5.7 3.6 0" stroke="currentColor" stroke-width="1.8"/>`,

    trade: `
        <path d="M4.2 7.4h7.3v5.8H4.2V7.4zM12.5 10.9h7.3v5.8h-7.3v-5.8z" stroke="currentColor" stroke-width="1.65"/>
        <path d="M6.2 10.3h3.2M14.5 13.8h3.2" stroke="currentColor" stroke-width="1.25"/>
        <path d="M7.5 6.1c1.1-1.3 2.8-2.1 4.7-2.1 2 0 3.7.8 4.8 2.2" stroke="currentColor" stroke-width="1.45"/>
        <path d="m16.7 3.9.6 2.6-2.7.2" stroke="currentColor" stroke-width="1.45"/>
        <path d="M16.5 18c-1.1 1.3-2.8 2.1-4.7 2.1-2 0-3.7-.8-4.8-2.2" stroke="currentColor" stroke-width="1.45"/>
        <path d="m7.3 20.1-.6-2.6 2.7-.2" stroke="currentColor" stroke-width="1.45"/>`,

    labor: `
        <path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" stroke="currentColor" stroke-width="1.8"/>
        <circle cx="9.5" cy="7" r="3.5" stroke="currentColor" stroke-width="1.8"/>
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" stroke="currentColor" stroke-width="1.8"/>`,

    footprints: `
        <path d="M8.4 5.1c1.1-.3 2.4.4 2.8 1.8.5 1.8-.2 4.3-1.7 4.7-1.4.4-3.1-1.3-3.6-3.1-.4-1.5.5-3.1 2.5-3.4z" stroke="currentColor" stroke-width="1.7"/>
        <path d="M15.9 12.3c1.1-.3 2.4.4 2.8 1.8.5 1.8-.2 4.3-1.7 4.7-1.4.4-3.1-1.3-3.6-3.1-.4-1.5.5-3.1 2.5-3.4z" stroke="currentColor" stroke-width="1.7"/>
        <path d="M6.4 3.2h.01M9.1 2.6h.01M11.4 4.2h.01M13.8 10.4h.01M16.5 9.8h.01M18.9 11.4h.01" stroke="currentColor" stroke-width="1.9"/>`,

    socioeconomic: `
        <path d="M12 3v18M5 7h14M6 7l-3 6h6L6 7zM18 7l-3 6h6l-3-6z" stroke="currentColor" stroke-width="1.8"/>
        <path d="M7 21h10" stroke="currentColor" stroke-width="1.8"/>`,
};

export const VIEWS = [
    { id: 'map', label: t('Mapa') },
    { id: 'bilateral', label: t('Mapa mundial'), hidden: true },
    { id: 'trend', label: t('Tendencias') },
    { id: 'country', label: t('Perfil país') },
    { id: 'treemap', label: t('Composición') },
    { id: 'ranking', label: t('Ranking') },
    { id: 'table', label: t('Tabla') },
];
