// Pictogramas nuevos (lote tropicales), Atlas Agrario de América Latina, 2-dic-2026. Dibujados a mano en el estilo de agro.js.
import { ov, talla, tallas, hoja, r2, rad } from './trazo.js';

// ─── Ayudas de trazado (solo producen cadenas d) ─────────────────────────────────────────────────────────────────
// Contorno cerrado y suave que pasa por los puntos (Catmull-Rom); un punto con tercer valor 1 queda en pico.
function cerrada(pts) {
  const n = pts.length;
  const tg = (i) => {
    const p = pts[i];
    if (p[2]) return [0, 0];
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
  };
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const t1 = tg(i);
    const t2 = tg((i + 1) % n);
    d += `C${r2(p1[0] + t1[0])} ${r2(p1[1] + t1[1])} ${r2(p2[0] - t2[0])} ${r2(p2[1] - t2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return `${d}Z`;
}

// De coordenadas propias de la pieza (u a lo largo, v de través) a la caja: origen (ox, oy), u con ángulo ang.
const ejes = (ox, oy, ang) => {
  const c = Math.cos(rad(ang));
  const s = Math.sin(rad(ang));
  return ([u, v, pico]) => [ox + u * c - v * s, oy + u * s + v * c, pico];
};

// Surco ahusado (hueco o pieza) a lo largo de una polilínea, con media anchura máxima w.
function surco(linea, w) {
  const n = linea.length;
  const izq = [];
  const der = [];
  for (let i = 0; i < n; i += 1) {
    const a = linea[Math.max(0, i - 1)];
    const b = linea[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    const k = w * Math.sin((Math.PI * i) / (n - 1)) ** 0.7;
    if (i === 0 || i === n - 1) continue;
    izq.push([linea[i][0] + nx * k, linea[i][1] + ny * k]);
    der.push([linea[i][0] - nx * k, linea[i][1] - ny * k]);
  }
  return cerrada([[...linea[0], 1], ...izq, [...linea[n - 1], 1], ...der.reverse()]);
}

// Curva cuadrática muestreada (para ejes de frutos y hojas).
const cuad = (p0, p1, p2, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  const a = (1 - t) ** 2;
  const b = 2 * t * (1 - t);
  const c = t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]];
});

// Fruto alargado sobre un eje (lista de puntos) con perfil de media anchura f(t).
function fruto(eje, f, { punta = 0.8, base = 0 } = {}) {
  const n = eje.length;
  const izq = [];
  const der = [];
  for (let i = 0; i < n; i += 1) {
    const a = eje[Math.max(0, i - 1)];
    const b = eje[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    const k = f(i / (n - 1));
    izq.push([eje[i][0] + nx * k, eje[i][1] + ny * k]);
    der.push([eje[i][0] - nx * k, eje[i][1] - ny * k]);
  }
  const ult = eje[n - 1];
  const pen = eje[n - 2];
  const l = Math.hypot(ult[0] - pen[0], ult[1] - pen[1]) || 1;
  const tip = [ult[0] + ((ult[0] - pen[0]) / l) * punta, ult[1] + ((ult[1] - pen[1]) / l) * punta];
  const pri = eje[0];
  const seg = eje[1];
  const l0 = Math.hypot(pri[0] - seg[0], pri[1] - seg[1]) || 1;
  const cola = [pri[0] + ((pri[0] - seg[0]) / l0) * base, pri[1] + ((pri[1] - seg[1]) / l0) * base];
  return cerrada([cola, ...izq, tip, ...der.reverse()]);
}

// ─── Soja: vaina de tres granos, vellosa, y hoja trifoliada ──────────────────────────────────────────────────────
const SOJA_EJE = ejes(13.4, 16.2, 40.7);
const SOJA_K = (u) => -1.4 * Math.sin((Math.PI * u) / 18);
const sojaPt = ([u, v, p]) => SOJA_EJE([u, v + SOJA_K(u), p]);
const SOJA_VAINA = [
  [-0.8, 0], [0.2, -1.8], [2.9, -4.2], [5.8, -3.2], [8.7, -4.3], [11.6, -3.2], [14.4, -4], [16.8, -2.2], [18.8, 0.4, 1],
  [16.6, 2.4], [14.3, 4], [11.5, 3.1], [8.6, 4.3], [5.7, 3.1], [2.8, 4.2], [0.2, 1.8],
].map(sojaPt);
const SOJA_GRANOS = [3, 8.6, 14].map((u) => {
  const [x, y] = sojaPt([u, 0]);
  return ov(x, y, 1.6, 1.45, 40.7);
}).join('');
const SOJA_PELOS = [2.9, 8.7, 14.4].flatMap((u) => [-1, 1].map((s) => {
  const [x1, y1] = sojaPt([u, s * 3.9]);
  const [x2, y2] = sojaPt([u + 0.6, s * 5]);
  return talla(x1, y1, x2, y2, 0, 0.3);
})).join('');

// ─── Caña de azúcar: tres tallos con nudos y hojas largas ────────────────────────────────────────────────────────
function tallo(x0, y0, x1, y1, w, nudos) {
  // nudos: fracciones del largo donde se corta el tallo
  const cortes = [0, ...nudos, 1];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy);
  const nx = (-dy / l) * (w / 2);
  const ny = (dx / l) * (w / 2);
  const hueco = 0.75 / l;
  let d = '';
  for (let i = 0; i < cortes.length - 1; i += 1) {
    const a = cortes[i] + (i ? hueco : 0);
    const b = cortes[i + 1] - (i < cortes.length - 2 ? hueco : 0);
    const pa = [x0 + dx * a, y0 + dy * a];
    const pb = [x0 + dx * b, y0 + dy * b];
    const ens = i < cortes.length - 2 ? 0.45 : 0; // el tallo se ensancha un poco bajo cada nudo
    const ex = (nx / (w / 2)) * ens;
    const ey = (ny / (w / 2)) * ens;
    d += `M${r2(pa[0] + nx)} ${r2(pa[1] + ny)}L${r2(pb[0] + nx + ex)} ${r2(pb[1] + ny + ey)}L${r2(pb[0] - nx - ex)} ${r2(pb[1] - ny - ey)}L${r2(pa[0] - nx)} ${r2(pa[1] - ny)}Z`;
  }
  return d;
}

// ─── Café: dos granos con su surco ───────────────────────────────────────────────────────────────────────────────
function granoCafe(cx, cy, a, b, giro) {
  const e = ejes(cx, cy, giro - 90); // u a lo largo del eje mayor
  const linea = Array.from({ length: 11 }, (_, i) => {
    const u = -b * 0.78 + (1.56 * b * i) / 10;
    return e([u, a * 0.16 * Math.sin((Math.PI * u) / (b * 0.78))]);
  });
  return { contorno: ov(cx, cy, b, a, giro - 90), surco: surco(linea, 0.95) };
}
const CAFE_A = granoCafe(10.2, 18.8, 5.6, 9, -24);
const CAFE_B = granoCafe(22, 12.8, 5.2, 8.4, 22);

// ─── Cacao: mazorca acanalada con pedúnculo ──────────────────────────────────────────────────────────────────────
const CACAO_E = ejes(13.6, 18.4, 120);
const CACAO_PERFIL = [[-12.4, 0], [-11.6, 2.8], [-9.2, 5.2], [-4.6, 6.4], [0.6, 6.2], [5.4, 4.9], [9.4, 2.7], [12.6, 0]];
const cacaoW = (u) => {
  for (let i = 0; i < CACAO_PERFIL.length - 1; i += 1) {
    const [u0, w0] = CACAO_PERFIL[i];
    const [u1, w1] = CACAO_PERFIL[i + 1];
    if (u >= u0 && u <= u1) return w0 + ((w1 - w0) * (u - u0)) / (u1 - u0);
  }
  return 0;
};
const CACAO_CONTORNO = cerrada([
  [-12.6, 0], [-11.6, -2.8], [-9.2, -5.2], [-4.6, -6.4], [0.6, -6.2], [5.4, -4.9], [9.4, -2.7], [13.2, 0.2, 1],
  [9.4, 2.7], [5.4, 4.9], [0.6, 6.2], [-4.6, 6.4], [-9.2, 5.2], [-11.6, 2.8],
].map(CACAO_E));
const cacaoSurco = (c, w) => surco(Array.from({ length: 13 }, (_, i) => {
  const u = -10.6 + (21.4 * i) / 12;
  return CACAO_E([u, c * cacaoW(u)]);
}), w);

// ─── Palma aceitera ──────────────────────────────────────────────────────────────────────────────────────────────
const PALMA_C = [15.6, 11.4];
const racimo = (cx, cy, r) => cerrada(Array.from({ length: 12 }, (_, i) => {
  const a = (360 * i) / 12;
  const k = i % 2 ? r * 0.84 : r;
  return [cx + Math.sin(rad(a)) * k, cy - Math.cos(rad(a)) * k * 1.12];
}));
const fronda = (x2, y2, curva, ancho = 3.4) => talla(PALMA_C[0], PALMA_C[1], x2, y2, curva, ancho);

// ─── Plátanos: mano de tres frutos ───────────────────────────────────────────────────────────────────────────────
const PLAT_J = [6.4, 9];
const platano = (p1, p2, w) => {
  const eje = cuad(PLAT_J, p1, p2, 14);
  return { d: fruto(eje, (t) => w * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(t, 0.86) / 1.06)), { punta: 0.9 }), eje };
};
const PLAT = [
  platano([14, 17.4], [29, 6.4], 2.9),
  platano([12, 25.4], [29, 18.2], 2.9),
  platano([7.4, 30.4], [22.4, 27.2], 2.8),
];

// ─── Maní: vaina estrangulada ────────────────────────────────────────────────────────────────────────────────────
const MANI_E = ejes(16, 16, -36);
const MANI_PERFIL = [[-11, 0], [-10.2, 3], [-7.6, 5], [-4.4, 5.2], [-1.4, 4], [0.6, 3.5], [2.8, 4.3], [5.6, 4.8], [8.6, 4], [10.6, 2], [11.4, 0]];
const maniW = (u) => {
  for (let i = 0; i < MANI_PERFIL.length - 1; i += 1) {
    const [u0, w0] = MANI_PERFIL[i];
    const [u1, w1] = MANI_PERFIL[i + 1];
    if (u >= u0 && u <= u1) return w0 + ((w1 - w0) * (u - u0)) / (u1 - u0);
  }
  return 0;
};
const MANI_CONTORNO = cerrada([
  ...MANI_PERFIL.slice(0, -1).map(([u, w]) => [u, -w]),
  [11.6, 0.3, 1],
  ...MANI_PERFIL.slice(1, -1).reverse().map(([u, w]) => [u, w]),
].map(MANI_E));
const maniSurco = (c, w) => surco(Array.from({ length: 15 }, (_, i) => {
  const u = -9.6 + (19.6 * i) / 14;
  return MANI_E([u, c * maniW(u)]);
}), w);

// ─── Tabaco: planta con hojas grandes y flores ───────────────────────────────────────────────────────────────────
const TAB_HOJAS = [
  [15.2, 27.6, 2.6, 21.6, -1.4, 6.4],
  [16.8, 24.4, 29.4, 18.8, 1.4, 6],
  [15.2, 19.4, 5, 12.6, -1.2, 5],
  [16.8, 16.6, 26.6, 10.4, 1.1, 4.4],
];
const flor = (x, y, ang) => {
  const e = ejes(x, y, ang - 90);
  return cerrada([[0, -0.55], [3, -0.6], [4.6, -2], [5.4, -1.4], [5.6, 0, 1], [5.4, 1.4], [4.6, 2], [3, 0.6], [0, 0.55]].map(e));
};

// ─── Girasol ─────────────────────────────────────────────────────────────────────────────────────────────────────
const GIR = [16, 12.2];
const GIR_PETALOS = Array.from({ length: 16 }, (_, i) => {
  const a = (360 * i) / 16;
  return hoja(GIR[0] + Math.sin(rad(a)) * 5.8, GIR[1] - Math.cos(rad(a)) * 5.8, a, 5.2, 1.2);
}).join('');

export const DIBUJOS = {
  soja: {
    n: 'Soja', g: 'cultivo',
    p: [
      cerrada(SOJA_VAINA),
      hoja(10, 12, -40, 11.4, 3.1),
      hoja(10, 12, 44, 9.2, 2.7) + hoja(10, 12, -124, 8.6, 2.6),
    ],
    h: SOJA_GRANOS,
    t: SOJA_PELOS,
    d: talla(9, 10.8, 4.4, 5.4, 0, 0.9),
    d2: talla(11, 11, 14.6, 7, 0, 0.8) + talla(8.6, 12.8, 4, 15.2, 0, 0.8),
    l: 'M13.4 16.2L10 12',
  },
  cana: {
    n: 'Caña de azúcar', g: 'cultivo',
    p: [
      tallo(10.6, 29.4, 8.8, 13.4, 3.2, [0.3, 0.62]) + tallo(16, 29.4, 16, 9, 3.4, [0.2, 0.45, 0.72]) + tallo(21.4, 29.4, 23.2, 13.4, 3.2, [0.36, 0.7]),
      talla(16, 9.6, 9.6, 1.6, -0.8, 2.4),
      talla(16, 9.6, 22.8, 1.8, 0.8, 2.4),
      talla(8.8, 13.8, 2, 6.4, -0.6, 2.2),
      talla(8.8, 13.8, 1.8, 20.4, 2.4, 2.2),
      talla(23.2, 13.8, 30, 6.4, 0.6, 2.2),
      talla(23.2, 13.8, 30.2, 20.4, -2.4, 2.2),
    ],
    l: 'M3.4 30.2H28.6',
  },
  cafe: {
    n: 'Granos de café', g: 'cultivo',
    p: [CAFE_A.contorno, CAFE_B.contorno],
    h: CAFE_A.surco,
    d: CAFE_B.surco,
    t: tallas([5.2, 15, 6.4, 23.4, -1.2, 0.8]),
    t1: tallas([18.6, 8.4, 17.6, 15.6, -1, 0.7]),
  },
  cacao: {
    n: 'Mazorca de cacao', g: 'cultivo',
    p: [
      CACAO_CONTORNO,
      'M19.2 8.6L22.6 3.2L24.8 4.4L21.6 9.6Z',
      'M21.4 3.4C22.6 2 25 1.8 26.4 3C26 4.6 24.4 5.6 23 5.4Z',
    ],
    h: cacaoSurco(-0.42, 0.7) + cacaoSurco(0.12, 0.7) + cacaoSurco(0.62, 0.6),
    t: tallas([10.4, 15.2, 11.6, 14.6, 0, 0.5], [12.6, 21.4, 13.8, 20.8, 0, 0.5]),
  },
  palma: {
    n: 'Palma aceitera', g: 'cultivo',
    p: [
      cerrada([[14.6, 11.6], [16.8, 11.6], [17, 18], [17.6, 25], [18.8, 29.6, 1], [12.6, 29.6, 1], [13.8, 25], [14.4, 18]]),
      racimo(19.2, 15.8, 2.7) + racimo(12.4, 16.6, 2.1),
      ov(PALMA_C[0], PALMA_C[1], 2.2, 1.8),
      fronda(6.4, 2.6, 2.2),
      fronda(25.2, 2.8, -2.2),
      fronda(15.8, 1.2, 0.4, 2.8),
      fronda(1.6, 11.8, 3.2),
      fronda(30, 12, -3.2),
      fronda(3, 19.6, 3.4, 3),
      fronda(28.8, 19.8, -3.4, 3),
    ],
    t: tallas([14.4, 15, 16.8, 16.6, 0, 0.5], [14.6, 19.4, 17.2, 21, 0, 0.5], [14.6, 23.8, 17.6, 25.6, 0, 0.5]),
    t1: ov(18.2, 15, 0.5) + ov(20.2, 16.4, 0.5) + ov(19, 17.4, 0.45) + ov(12, 16.2, 0.45),
  },
  platano: {
    n: 'Mano de plátanos', g: 'cultivo',
    p: [
      PLAT[0].d, PLAT[1].d, PLAT[2].d,
      'M7.6 9.6L2.2 4.6L4 2.6L9.2 8Z',
    ],
  },
  coco: {
    n: 'Cocos', g: 'cultivo',
    p: [
      ov(22.4, 9.6, 7.4, 7.6),
      'M2.4 19.6A8.6 5 0 0 1 19.6 19.6A8.6 9.6 0 0 1 2.4 19.6Z',
    ],
    h: ov(20.4, 7.2, 1.25) + ov(24.6, 7.2, 1.25) + ov(22.5, 10.8, 1.25),
    t: tallas([16.6, 6, 16.4, 13.6, -1.2, 0.7], [28, 6, 28.2, 13.6, 1.2, 0.7]),
    d: ov(11, 19.6, 7.1, 3.7) + ov(11, 19.8, 4.4, 1.9),
    t1: tallas([5, 25, 9.2, 28.2, 0.8, 0.7], [12.8, 28.2, 17, 25, 0.8, 0.7]),
  },
  tabaco: {
    n: 'Planta de tabaco', g: 'cultivo',
    p: [
      TAB_HOJAS.map(([x1, y1, x2, y2, c, w]) => talla(x1, y1, x2, y2, c, w)).join(''),
      flor(16, 8.6, 0) + flor(14.6, 9.6, -38) + flor(17.4, 9.6, 38),
    ],
    h: TAB_HOJAS.map(([x1, y1, x2, y2, c]) => {
      const ax = x1 + (x2 - x1) * 0.12;
      const ay = y1 + (y2 - y1) * 0.12;
      const bx = x1 + (x2 - x1) * 0.86;
      const by = y1 + (y2 - y1) * 0.86;
      return talla(ax, ay, bx, by, c * 0.8, 0.9);
    }).join(''),
    l: 'M16 30.4V9.4',
  },
  mate: {
    n: 'Mate y yerba', g: 'cultivo',
    p: [
      cerrada([[9.4, 10.6], [12, 8.8], [16, 8.4], [19, 9.6], [19.4, 10.8], [18.8, 13], [21.6, 16.4], [22.6, 20.6], [21, 26.4], [15.6, 29.4], [9.6, 28.6], [6.2, 24.8], [5.6, 19.4], [7.6, 15], [9.4, 12.6]]),
      hoja(21.6, 29.8, 72, 8.4, 2.2),
      hoja(21.8, 29.2, 36, 7.4, 2),
    ],
    h: talla(8.6, 12, 19.6, 12, 0.3, 1.1),
    d: talla(23, 29.4, 28, 27.6, 0, 0.7),
    d2: talla(22.8, 28, 25.6, 24.4, 0, 0.7),
    t: tallas([8.4, 19, 10, 26.4, -1, 0.8], [12, 20, 13, 27.6, -0.6, 0.6]),
    l: 'M14.6 10L23.6 2.4C24.4 1.8 25.4 1.8 26.2 2.4',
  },
  caucho: {
    n: 'Caucho natural', g: 'cultivo',
    p: [
      cerrada([[9, 1.4, 1], [12.4, 1.4, 1], [13.6, 4.2, 1], [15.4, 1.4, 1], [18.8, 1.4, 1], [18, 5.4], [18.2, 12], [18.6, 20], [19.4, 26], [21.8, 29.6, 1], [16.4, 28.8], [13.4, 29.9, 1], [10.2, 28.8], [5, 29.6, 1], [7.8, 26], [8.6, 20], [8.8, 12], [9.4, 5.4]]),
      'M18.4 20.2L22.4 21.2L22.2 22.4L18.4 21.8Z',
      'M20.2 23.6H29.4C29.4 27.2 27.2 29.4 24.8 29.4S20.2 27.2 20.2 23.6Z',
    ],
    h: tallas([8.2, 5.8, 18.8, 9.6, -0.4, 1.3], [8.2, 10.8, 18.8, 14.6, -0.4, 1.3], [8.4, 15.8, 18.8, 19.6, -0.4, 1.3]) + 'M17.6 9.4H18.9V20.2H17.6Z',
    t: tallas([10.4, 21, 10, 28, 0, 0.6], [13.4, 21.6, 13.6, 28.6, 0, 0.6], [12.4, 2.4, 12.6, 6, 0, 0.5]),
  },
  girasol: {
    n: 'Girasol', g: 'cultivo',
    p: [
      ov(GIR[0], GIR[1], 4.4),
      GIR_PETALOS,
      hoja(16, 27.4, -64, 8.4, 2.4) + hoja(16, 25, 64, 7.4, 2.1),
    ],
    t: ov(14.4, 10.8, 0.55) + ov(17.6, 10.8, 0.55) + ov(16, 12.4, 0.55) + ov(14.4, 14, 0.55) + ov(17.6, 14, 0.55) + ov(16, 9.2, 0.55) + ov(16, 15.6, 0.55),
    l: 'M16 23.4V30.4',
  },
  mani: {
    n: 'Maní', g: 'cultivo',
    p: [MANI_CONTORNO],
    h: maniSurco(-0.45, 0.65) + maniSurco(0.05, 0.65) + maniSurco(0.55, 0.6),
    t: [-8, -5, -2.4, 2.6, 5.4, 8.2].map((u) => {
      const w = maniW(u);
      const [x1, y1] = MANI_E([u - 0.5, -w * 0.85]);
      const [x2, y2] = MANI_E([u + 0.5, w * 0.85]);
      return talla(x1, y1, x2, y2, 0.6, 0.45);
    }).join(''),
  },
};
