// Trazo común de los pictogramas nuevos del Atlas Agrario de América Latina (2-dic-2026).
// Las herramientas son las de js/pictos/agro.js (copia del Atlas de Andalucía, que no se toca), aquí exportadas para
// dibujar en el mismo estilo: xilografía de atlas antiguo, silueta maciza de una tinta (currentColor) en caja 32 x 32;
// cabezas de ganado mirando a la izquierda y cuello cortado; «tallas» (cortes finos) desde 28 px.
//
// Formato de un icono: { n: nombre, g: 'ganado'|'cultivo'|'uso', p: [trazos macizos], h: huecos siempre abiertos
// (van con p[0]), t: tallas de p[0] solo desde 28 px, d / t1: huecos y tallas de p[1], d2 / t2: de p[2],
// l: trazo de línea (sin relleno) }. fill-rule evenodd: un óvalo dentro de la silueta abre hueco.

const CAJA = 32;
const GROSOR = 1.7;
const GROSOR_PEQUENO = 2.1; // hasta 20 px, para que la línea no se quede en gris
const DESDE_DETALLE = 28; // px a partir de los que se abren las tallas

const r2 = (v) => Math.round(v * 100) / 100;
const rad = (g) => (g * Math.PI) / 180;

// Óvalo como subtrazado; dentro de una silueta abre un hueco y dentro de un hueco vuelve a dar tinta.
function ov(cx, cy, rx, ry = rx, giro = 0) {
  const c = Math.cos(rad(giro));
  const s = Math.sin(rad(giro));
  const a = `${r2(cx - rx * c)} ${r2(cy - rx * s)}`;
  const b = `${r2(cx + rx * c)} ${r2(cy + rx * s)}`;
  return `M${a}A${rx} ${ry} ${giro} 1 0 ${b}A${rx} ${ry} ${giro} 1 0 ${a}Z`;
}

// Corte de buril: una lente fina entre dos puntos, con su curva.
function talla(x1, y1, x2, y2, curva = 0, ancho = 0.9) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const q = (k) => `${r2(mx + nx * k)} ${r2(my + ny * k)}`;
  return `M${r2(x1)} ${r2(y1)}Q${q(curva + ancho)} ${r2(x2)} ${r2(y2)}Q${q(curva - ancho)} ${r2(x1)} ${r2(y1)}Z`;
}
const tallas = (...lista) => lista.map((a) => talla(...a)).join('');

// Hoja o foliolo: lente que sale de (x, y) con ángulo desde la vertical.
function hoja(x, y, ang, largo, ancho) {
  const x2 = x + Math.sin(rad(ang)) * largo;
  const y2 = y - Math.cos(rad(ang)) * largo;
  return talla(x, y, x2, y2, 0, ancho * 2);
}

// Espiga: granos a pares sobre un eje que puede cabecear, con barbas opcionales.
function espiga({ x, y, giro = 0, cabeceo = 0, pares, paso, rx, ry, abre = 26, barba = 0 }) {
  let px = x;
  let py = y;
  let granos = '';
  let barbas = '';
  let eje = `M${r2(x)} ${r2(y)}`;
  const grano = (bx, by, b, a) => {
    const dx = Math.sin(rad(b));
    const dy = -Math.cos(rad(b));
    granos += ov(bx + dx * rx, by + dy * rx, rx, ry, b - 90);
    if (barba) {
      const ax = bx + dx * rx * 2;
      const ay = by + dy * rx * 2;
      const db = a + (b - a) * 0.4;
      barbas += `M${r2(ax)} ${r2(ay)}L${r2(ax + Math.sin(rad(db)) * barba)} ${r2(ay - Math.cos(rad(db)) * barba)}`;
    }
  };
  for (let i = 0; i < pares; i += 1) {
    const a = giro + (cabeceo * (i + 0.5)) / pares;
    grano(px, py, a - abre, a);
    grano(px, py, a + abre, a);
    px += Math.sin(rad(a)) * paso;
    py -= Math.cos(rad(a)) * paso;
    eje += `L${r2(px)} ${r2(py)}`;
  }
  grano(px, py, giro + cabeceo, giro + cabeceo);
  return { granos, eje, barbas };
}

const SURCOS = 'M2 26.4C10 24.8 22 24.8 30 26.4M2 30C10 28.4 22 28.4 30 30';
const OLA = (y) => `M2 ${y}c2.3-2 4.7-2 7 0s4.7 2 7 0 4.7-2 7 0 4.7 2 7 0`;


export { CAJA, ov, talla, tallas, hoja, espiga, SURCOS, OLA, r2, rad };

function piezas(ic, detalle) {
  return ic.p.map((d, i) => {
    let extra = '';
    if (i === 0) extra = (ic.h || '') + (detalle ? ic.t || '' : '');
    if (i === 1) extra = (ic.d || '') + (detalle ? ic.t1 || '' : '');
    if (i === 2) extra = (ic.d2 || '') + (detalle ? ic.t2 || '' : '');
    return d + extra;
  });
}

function interior(ic, tam) {
  const detalle = tam >= DESDE_DETALLE;
  const grosor = tam <= 20 ? GROSOR_PEQUENO : GROSOR;
  const relleno = piezas(ic, detalle).map((d) => `<path d="${d}"/>`).join('');
  const linea = ic.l
    ? `<path fill="none" stroke="currentColor" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round" d="${ic.l}"/>`
    : '';
  return `<g fill="currentColor" fill-rule="evenodd">${relleno}</g>${linea}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// El tamaño va también en style: varias hojas del Atlas fijan width, display u overflow de todo svg de su panel.
function abrirSvg(clave, tam, titulo, estilo = 'display:inline-block;vertical-align:-.15em') {
  const a11y = titulo ? `role="img" aria-label="${esc(titulo)}"` : 'aria-hidden="true" focusable="false"';
  const t = titulo ? `<title>${esc(titulo)}</title>` : '';
  return `<svg class="picto picto-${clave}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CAJA} ${CAJA}" width="${tam}" height="${tam}" ${a11y} style="flex:none;width:${tam}px;height:${tam}px;max-width:none;${estilo}">${t}`;
}


/** SVG de un icono de una tabla {clave: icono}; '' si no está. */
export function pintar(tabla, clave, { tam = 24, titulo } = {}) {
  const ic = tabla[clave];
  if (!ic) return '';
  const rotulo = titulo === undefined ? ic.n : titulo;
  return `${abrirSvg(clave, tam, rotulo)}${interior(ic, tam)}</svg>`;
}
