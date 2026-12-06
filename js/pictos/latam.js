// Del producto al pictograma, para el Atlas Agrario de América Latina (1-dic-2026).
// Los dibujos son los de js/pictos/agro.js (copia del Atlas de Andalucía) y, desde el 2-dic-2026, los nuevos de LATAM
// en el mismo estilo (js/pictos/dibujos_ganado.js, dibujos_tropicales.js, dibujos_huerta.js; trazo común en trazo.js;
// hoja de contacto: build/v2/hoja_pictos.mjs). Aquí está la tabla «nombre en la base» → «clave del dibujo», y el
// HTML pequeño que lo pone junto a un texto.
//
// Regla de la casa (Juan): solo lo que tiene un dibujo honrado. Lo que no lo tiene (especias, oleaginosas menores,
// té, «otras frutas»…) da null y no se pinta nada: ni hueco ni icono de relleno.
//
//   pictoDeProducto('Maize (corn)')   'maiz'         pictoDeProducto('Pepper (Piper spp.), raw')  null
//   htmlPicto('Wheat', { tam: 18 })   '<span class="pic-prod">…svg…</span>'  o ''
//
// Acepta el nombre original de la base (inglés FAO), el rótulo corto que ve el usuario (en español o en inglés:
// «Maíz», «Maize») y los usos del suelo, que en landuse.json vienen en español («Tierra de cultivo»).

import { picto, CLAVES_PICTO } from './agro.js';
import { pintar } from './trazo.js';
import { DIBUJOS as D_GANADO } from './dibujos_ganado.js';
import { DIBUJOS as D_TROPICALES } from './dibujos_tropicales.js';
import { DIBUJOS as D_HUERTA } from './dibujos_huerta.js';
import { DIBUJOS as D_ELABORADOS } from './dibujos_elaborados.js';

const NUEVOS = { ...D_GANADO, ...D_TROPICALES, ...D_HUERTA, ...D_ELABORADOS };
const CLAVES = [...CLAVES_PICTO, ...Object.keys(NUEVOS)];
import { ITEM_LABEL_ES } from '../utils.js?v=20260908b';

// ── Nombre original de la base → clave de agro.js ───────────────────────────────────────────────────────────────
const ORIGINALES = {
  // Cereales: el dibujo propio para trigo, cebada, centeno y maíz; la gavilla para el resto de cereales.
  'Wheat': 'trigo',
  'Barley': 'cebada',
  'Rye': 'centeno',
  'Maize (corn)': 'maiz',
  'Green corn (maize)': 'maiz',
  'Rice': 'cereal',
  'Oats': 'cereal',
  'Sorghum': 'cereal',
  'Millet': 'cereal',
  'Triticale': 'cereal',
  'Canary seed': 'cereal',
  'Cereals n.e.c.': 'cereal',
  // Legumbres
  'Beans, dry': 'legumbre',
  'Chick peas, dry': 'legumbre',
  'Lentils, dry': 'legumbre',
  'Peas, dry': 'legumbre',
  'Cow peas, dry': 'legumbre',
  'Pigeon peas, dry': 'legumbre',
  'Lupins': 'legumbre',
  'Vetches': 'legumbre',
  'Other pulses n.e.c.': 'legumbre',
  'Broad beans and horse beans, dry': 'haba',
  'Broad beans and horse beans, green': 'haba',
  // Olivo, vid, higo
  'Olives': 'olivo',
  'Olive oil': 'aceite',
  'Grapes': 'uva',
  'Wine': 'vino',
  'Raisins': 'pasa',
  'Figs': 'higo',
  // Fruta de pepita y de hueso (el dibujo «fruta» es una manzana; cítricos y tropicales quedan sin icono)
  'Apples': 'fruta',
  'Pears': 'fruta',
  'Quinces': 'fruta',
  'Peaches and nectarines': 'fruta',
  'Apricots': 'fruta',
  'Plums and sloes': 'fruta',
  'Cherries': 'fruta',
  'Sour cherries': 'fruta',
  // Hortalizas de hoja y de cabeza (el dibujo es una col; el tomate o la cebolla no se dibujan como col)
  'Cabbages': 'hortaliza',
  'Cauliflowers and broccoli': 'hortaliza',
  'Lettuce and chicory': 'hortaliza',
  'Spinach': 'hortaliza',
  'Other vegetables, fresh n.e.c.': 'hortaliza',
  // Fibras: algodón y fibras vegetales → huso; lino y cáñamo con su planta
  'Seed cotton, unginned': 'industrial',
  'Cotton lint, ginned': 'industrial',
  'Jute, raw or retted': 'industrial',
  'Kenaf, and other textile bast fibres, raw or retted': 'industrial',
  'Ramie, raw or retted': 'industrial',
  'Sisal, raw': 'industrial',
  'Abaca, manila hemp, raw': 'industrial',
  'Agave fibres, raw, n.e.c.': 'industrial',
  'Other fibre crops, raw, n.e.c.': 'industrial',
  'Flax, raw or retted': 'lino',
  'Linseed': 'lino',
  'True hemp, raw or retted': 'canamo',
  'Hempseed': 'canamo',
  // Ganado (animales y su carne; los pollos, búfalos y camélidos no tienen dibujo)
  'Cattle': 'vaca',
  'Cattle, dairy': 'vaca',
  'Cattle, non-dairy': 'vaca',
  'Bovine Meat': 'vaca',
  'Meat of cattle boneless, fresh or chilled': 'vaca',
  'Meat of cattle with the bone, fresh or chilled': 'vaca',
  'Horses': 'caballo',
  'Mules': 'mula',
  'Asses': 'asno',
  'Sheep': 'oveja',
  'Meat of sheep, fresh or chilled': 'oveja',
  'Goats': 'cabra',
  'Pigs': 'cerdo',
  'Pigmeat': 'cerdo',
  'Meat of pig boneless, fresh or chilled': 'cerdo',
  'Meat of pig with the bone, fresh or chilled': 'cerdo',
  'Bees': 'colmena',
  // Usos del suelo (landuse.json en español; las claves en inglés y los nombres FAO de la tabla de comercio)
  'Tierra de cultivo': 'labor',
  'cropland': 'labor',
  'Arable land': 'labor',
  'Pastos': 'dehesa_pasto',
  'pasture': 'dehesa_pasto',
  'Bosque': 'monte',
  'forest': 'monte',
  'Forest land': 'monte',
  'Permanent crops': 'lenosos',
  // Derivados del comercio (Juan, 3-dic-2026: «muchos productos no tienen logo»): el dibujo de su materia prima
  // cuando es una sola y tiene dibujo (torta y aceite de soja → soja, azúcar y melaza → caña, harina → trigo…).
  // Los mixtos o sin materia prima clara (preparados alimenticios, bebidas, piensos, «otras frutas», alcohol) no llevan.
  'Cake of  soya beans': 'soja', 'Cake of soya beans': 'soja', 'Soya bean oil': 'soja',
  'Raw cane or beet sugar (centrifugal only)': 'cana', 'Refined sugar': 'cana', 'Molasses': 'cana',
  'Sugar confectionery': 'cana',
  'Rice, paddy (rice milled equivalent)': 'cereal', 'Rice, milled': 'cereal', 'Husked rice': 'cereal',
  'Rice, broken': 'cereal', 'Cereal preparations': 'cereal', 'Breakfast cereals': 'cereal',
  'Cereal straw, husks, unprepared, ground, pressed, or in the form of pellets': 'cereal',
  'Beer of barley, malted': 'cebada', 'Malt, whether or not roasted': 'cebada',
  'Brewing or distilling dregs and waste': 'cebada',
  'Wheat and meslin flour': 'trigo', 'Bran of wheat': 'trigo', 'Uncooked pasta, not stuffed or otherwise prepared': 'trigo',
  'Pastry': 'trigo', "Mixes and doughs for the preparation of bakers' wares": 'trigo',
  'Flour of maize': 'maiz', 'Bran of maize': 'maiz', 'Gluten feed and meal': 'maiz',
  'Orange juice': 'citrico', 'Orange juice, concentrated': 'citrico', 'Grapefruit juice, concentrated': 'citrico',
  'Grapefruit juice': 'citrico',
  'Pineapple juice': 'pina', 'Juice of pineapples, concentrated': 'pina',
  'Apple juice': 'fruta', 'Apple juice, concentrated': 'fruta',
  'Sunflower-seed oil, crude': 'girasol', 'Cake of sunflower seed': 'girasol',
  'Oil of palm kernel': 'palma', 'Palm kernels': 'palma',
  'Potatoes, frozen': 'papa', 'Cassava, dry': 'yuca', 'Paste of tomatoes': 'tomate',
  'Groundnuts, shelled': 'mani', 'Coffee extracts': 'cafe', 'Cocoa paste not defatted': 'cacao',
  'Cocoa butter, fat and oil': 'cacao', 'Cocoa powder and cake': 'cacao',
  'Cigars and cheroots': 'tabaco', 'Natural rubber in other forms': 'caucho',
  'Shorn wool, greasy, including fleece-washed shorn wool': 'oveja',
  'Pig fat, rendered': 'cerdo', 'Tallow': 'vaca',
  'Skim milk and whey powder': 'lechera', 'Whole milk powder': 'lechera', 'Whole milk, evaporated': 'lechera',
  'Cheese from whole cow milk': 'lechera',
  'Natural honey': 'colmena',
  'Cake of  linseed': 'lino', 'Cake of linseed': 'lino',
  'Cotton seed': 'industrial', 'Cake of cottonseed': 'industrial',
  'Bran of pulses': 'legumbre',
  'Vegetables frozen': 'hortaliza', 'Vegetables preserved nes (o/t vinegar)': 'hortaliza',
  'Brazil nuts, shelled': 'nuez',
  // Partidas mezcladas: dibujo genérico de lo que son (js/pictos/dibujos_elaborados.js), nunca un cultivo.
  'Other non-alcoholic caloric beverages': 'botella', 'Juice of fruits n.e.c.': 'botella',
  'Undenatured ethyl alcohol of an alcoholic strength by volume of less than 80% vol; spirits, liqueurs and other spirituous beverages': 'botella',
  'Food preparations n.e.c.': 'conserva', 'Fruit prepared n.e.c.': 'conserva', 'Fat preparations n.e.c.': 'conserva',
  'Sugar and syrups n.e.c.': 'conserva', 'Other fructose and syrup': 'conserva',
  'Vegetable products for feed n.e.c.': 'pienso', 'Feed, other concentrates nes': 'pienso',
  'Dog or cat food, put up for retail sale': 'pienso', 'Pulp, waste of fruit for feed': 'pienso', 'Beet pulp': 'pienso',
  'Meat meal': 'pienso', 'Food wastes': 'pienso',
  'Flours and meals of oil seeds or oleaginous fruits, except those of mustard': 'pienso',
};

// ── Grupos y categorías, y nombres sueltos en español o en inglés ───────────────────────────────────────────────
const ALIAS = {
  // grupos
  'Cereals': 'cereal', 'Cereales': 'cereal', 'Cereal': 'cereal',
  'Pulses': 'legumbre', 'Legumes': 'legumbre', 'Legumbres': 'legumbre',
  'Fruit': 'fruta', 'Fruits': 'fruta', 'Fruta': 'fruta', 'Frutas': 'fruta',
  'Vegetables': 'hortaliza', 'Hortalizas': 'hortaliza', 'Hortaliza': 'hortaliza',
  'Industrial crops': 'industrial', 'Fibre crops': 'industrial', 'Cultivos industriales': 'industrial', 'Fibras': 'industrial',
  'Fodder': 'forraje', 'Forage': 'forraje', 'Forrajes': 'forraje', 'Forraje': 'forraje',
  'Olive': 'olivo', 'Olivar': 'olivo', 'Olivo': 'olivo', 'Aceitunas': 'olivo',
  'Aceite de oliva': 'aceite', 'Aceite': 'aceite', 'Vino': 'vino', 'Uva': 'uva',
  'Cattle meat': 'vaca', 'Vacuno': 'vaca', 'Bovino': 'vaca', 'Bovinos': 'vaca',
  'Pasas': 'pasa', 'Higo': 'higo',
  // usos del suelo con otros nombres
  'Pasture': 'dehesa_pasto', 'Forest': 'monte', 'Cropland': 'labor',
  'Tierra de labor': 'labor', 'Tierra arable': 'labor', 'Cultivos permanentes': 'lenosos',
  'Pastos y praderas': 'dehesa_pasto', 'Bosques': 'monte',
  // ganado en singular o en español
  'Caballos': 'caballo', 'Mulas': 'mula', 'Asnos': 'asno', 'Ovejas': 'oveja', 'Cabras': 'cabra', 'Cerdos': 'cerdo',
  'Colmenas': 'colmena', 'Abejas': 'colmena', 'Bees': 'colmena', 'Beehives': 'colmena',
  'Maize': 'maiz', 'Maíz': 'maiz', 'Lino': 'lino', 'Cáñamo': 'canamo', 'Habas': 'haba',
};

// ── Dibujos nuevos de LATAM (js/pictos/dibujos_*.js, 2-dic-2026: Juan, «hay animales sin logo como patos… buscar
// algo… y lo mismo en usos del suelo y cultivos») ───────────────────────────────────────────────────────────────
const ORIGINALES_NUEVOS = {
  // Ganado
  'Chickens': 'gallina', 'Chickens, broilers': 'gallina', 'Chickens, layers': 'gallina', 'Poultry Meat': 'gallina',
  'Meat of chickens, fresh or chilled': 'gallina',
  'Ducks': 'pato', 'Geese': 'ganso', 'Turkeys': 'pavo', 'Rabbits and hares': 'conejo',
  'Buffaloes': 'bufalo', 'Buffalo': 'bufalo', 'Camelids, other': 'llama', 'Rodents, other': 'cuy',
  'Eggs': 'huevo', 'Hen eggs in shell, fresh': 'huevo', 'Milk - Excluding Butter': 'lechera', 'Raw milk of cattle': 'lechera',
  'Mutton & Goat Meat': 'oveja',
  // Usos del suelo
  'Urbano': 'urbano', 'urban': 'urbano', 'Otra vegetación natural': 'monte_bajo', 'other_natural': 'monte_bajo',
  // Tropicales e industriales
  'Soya beans': 'soja', 'Sugar cane': 'cana', 'Coffee, green': 'cafe', 'Cocoa beans': 'cacao', 'Oil palm fruit': 'palma',
  'Palm oil': 'palma', 'Bananas': 'platano', 'Plantains and cooking bananas': 'platano', 'Coconuts, in shell': 'coco',
  'Unmanufactured tobacco': 'tabaco', 'Maté leaves': 'mate', 'Natural rubber in primary forms': 'caucho',
  'Sunflower seed': 'girasol', 'Groundnuts, excluding shelled': 'mani',
  // Huerta, raíces y frutas
  'Potatoes': 'papa', 'Cassava, fresh': 'yuca', 'Sweet potatoes': 'batata', 'Yams': 'batata', 'Taro': 'batata',
  'Yautia': 'batata', 'Edible roots and tubers with high starch or inulin content, n.e.c., fresh': 'batata',
  'Oranges': 'citrico', 'Lemons and limes': 'citrico', 'Tangerines, mandarins, clementines': 'citrico',
  'Pomelos and grapefruits': 'citrico', 'Other citrus fruit, n.e.c.': 'citrico',
  'Avocados': 'aguacate', 'Mangoes, guavas and mangosteens': 'mango', 'Pineapples': 'pina',
  'Watermelons': 'sandia', 'Cantaloupes and other melons': 'sandia', 'Tomatoes': 'tomate',
  'Chillies and peppers, green (Capsicum spp. and Pimenta spp.)': 'aji',
  'Chillies and peppers, dry (Capsicum spp., Pimenta spp.), raw': 'aji',
  'Onions and shallots, dry (excluding dehydrated)': 'cebolla', 'Onions and shallots, green': 'cebolla',
  'Green garlic': 'cebolla', 'Leeks and other alliaceous vegetables': 'cebolla',
  'Pumpkins, squash and gourds': 'calabaza', 'Strawberries': 'fresa', 'Raspberries': 'fresa', 'Blueberries': 'fresa',
  'Currants': 'fresa', 'Other berries and fruits of the genus vaccinium n.e.c.': 'fresa',
  'Walnuts, in shell': 'nuez', 'Chestnuts, in shell': 'nuez', 'Hazelnuts, in shell': 'nuez', 'Almonds, in shell': 'nuez',
  'Cashew nuts, in shell': 'nuez', 'Pistachios, in shell': 'nuez', 'Brazil nuts, in shell': 'nuez',
  'Other nuts (excluding wild edible nuts and groundnuts), in shell, n.e.c.': 'nuez',
  'Quinoa': 'quinua',
  'Peas, green': 'legumbre', 'Other beans, green': 'legumbre', 'String beans': 'legumbre',
};
const ALIAS_NUEVOS = {
  'Aves': 'gallina', 'Pollos': 'gallina', 'Gallinas': 'gallina', 'Poultry': 'gallina', 'Patos': 'pato', 'Gansos': 'ganso',
  'Pavos': 'pavo', 'Conejos': 'conejo', 'Búfalos': 'bufalo', 'Camélidos': 'llama', 'Llamas': 'llama', 'Huevos': 'huevo',
  'Leche': 'lechera', 'Milk': 'lechera', 'Urban': 'urbano', 'Other natural vegetation': 'monte_bajo',
  'Soja': 'soja', 'Caña de azúcar': 'cana', 'Café': 'cafe', 'Cacao': 'cacao', 'Plátano': 'platano', 'Plátanos': 'platano',
  'Banano': 'platano', 'Tabaco': 'tabaco', 'Yerba mate': 'mate', 'Girasol': 'girasol', 'Maní': 'mani', 'Cacahuete': 'mani',
  'Papa': 'papa', 'Patata': 'papa', 'Yuca': 'yuca', 'Mandioca': 'yuca', 'Cítricos': 'citrico', 'Citrus': 'citrico',
  'Naranjas': 'citrico', 'Aguacate': 'aguacate', 'Mango': 'mango', 'Piña': 'pina', 'Tomate': 'tomate', 'Quinua': 'quinua',
  'Frutos secos': 'nuez', 'Nuts': 'nuez', 'Raíces y tubérculos': 'papa', 'Roots and tubers': 'papa',
};

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const sinParentesis = (s) => String(s).replace(/\s*\([^)]*\)/g, '').trim();

const TABLA = new Map();
const poner = (nombre, clave) => {
  if (!nombre || !CLAVES.includes(clave)) return;
  const k = norm(nombre);
  if (k && !TABLA.has(k)) TABLA.set(k, clave);
};
for (const [orig, clave] of Object.entries(ORIGINALES)) {
  poner(orig, clave);
  poner(sinParentesis(orig), clave); // «Maize (corn)» → «Maize», rótulo corto en inglés
  poner(ITEM_LABEL_ES.get(orig), clave); // rótulo en español de utils.js
}
for (const [nombre, clave] of Object.entries(ALIAS)) poner(nombre, clave);
for (const [orig, clave] of Object.entries(ORIGINALES_NUEVOS)) {
  poner(orig, clave);
  poner(sinParentesis(orig), clave);
  poner(ITEM_LABEL_ES.get(orig), clave);
}
for (const [nombre, clave] of Object.entries(ALIAS_NUEVOS)) poner(nombre, clave);

/** Clave de agro.js de un producto, grupo o uso del suelo de LATAM, o null si no tiene dibujo honrado. */
export function pictoDeProducto(nombre) {
  if (nombre == null || nombre === '' || nombre === 'all') return null;
  return TABLA.get(norm(nombre)) ?? null;
}

// ── HTML junto a un texto ───────────────────────────────────────────────────────────────────────────────────────
// Estilo propio del pictograma (el visor.html no se toca): caja cuadrada del tamaño pedido, ocre suave sobre
// fondo claro; sobre fondo oscuro (puntero, celdas del treemap) hereda el color del texto con .pic-prod--tinta.
const ESTILO = `
.pic-prod { display: inline-flex; flex: none; width: var(--pt, 18px); height: var(--pt, 18px); margin-right: 6px; vertical-align: -4px; color: #a9791f; line-height: 0; }
.pic-prod svg { display: block; width: 100%; height: 100%; }
.pic-prod--tinta { color: inherit; opacity: .88; }
.pic-prod--cola { margin: 0 0 0 7px; }
.pic-prod--lista { margin: 0 8px 0 0; }
.pic-prod--vivo { color: var(--ocre-vivo, #f0b23d); }
.picker-item.selected .pic-prod { color: currentColor; }
`;
if (typeof document !== 'undefined' && !document.getElementById('pic-prod-estilo')) {
  const st = document.createElement('style');
  st.id = 'pic-prod-estilo';
  st.textContent = ESTILO;
  document.head.appendChild(st);
}

/**
 * Pictograma como HTML en línea, o '' si el producto no tiene dibujo (entonces no se pinta nada).
 * @param {string} nombre  nombre de la base, rótulo corto o uso del suelo
 * @param {{tam?: number, clase?: string}} op  tam en px (18-20); clase: 'tinta' (color del texto), 'vivo' (ocre claro, fondo oscuro) 'cola' (el icono va detrás del texto) o 'lista' (delante, con hueco si no hay dibujo)
 */
export function htmlPicto(nombre, { tam = 18, clase = '' } = {}) {
  const clave = pictoDeProducto(nombre);
  // 'lista': el icono va delante del nombre; sin dibujo deja el hueco para que los nombres queden alineados
  const hueco = clase === 'lista' ? `<span class="pic-prod pic-prod--lista" style="--pt:${tam}px" aria-hidden="true"></span>` : '';
  if (!clave) return hueco;
  const svg = NUEVOS[clave] ? pintar(NUEVOS, clave, { tam, titulo: '' }) : picto(clave, { tam, titulo: '' });
  if (!svg) return hueco;
  const mod = clase ? ` pic-prod--${clase}` : '';
  return `<span class="pic-prod${mod}" style="--pt:${tam}px" aria-hidden="true">${svg}</span>`;
}

/** Igual que htmlPicto pero como nodo del DOM (o null), para las vistas que montan con createElement. */
export function nodoPicto(nombre, op = {}) {
  const html = htmlPicto(nombre, op);
  if (!html) return null;
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content.firstElementChild;
}
