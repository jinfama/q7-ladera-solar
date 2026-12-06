// Pictogramas nuevos (lote huerta), Atlas Agrario de América Latina, 2-dic-2026. Dibujados a mano en el estilo de agro.js.
import { ov, talla, tallas, hoja, r2, rad } from './trazo.js';

// ─── Ayudas de trazo (solo devuelven cadenas d) ─────────────────────────────────────────────────────────────────
// Curva cerrada y suave que pasa por los puntos (Catmull-Rom a Bézier cúbicas).
function suave(pts) {
  const n = pts.length;
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return `${d}Z`;
}

// Óvalo abollado: radios relativos en `bultos`, repartidos en la vuelta.
function bulto(cx, cy, rx, ry, giro, bultos) {
  const c = Math.cos(rad(giro));
  const s = Math.sin(rad(giro));
  return suave(bultos.map((k, i) => {
    const a = (2 * Math.PI * i) / bultos.length;
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    return [cx + x * c - y * s, cy + x * s + y * c];
  }));
}

// Cuerpo fusiforme a lo largo de una curva c(t), con semiancho w(t).
function fusiforme(c, w, n = 18) {
  const izq = [];
  const der = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const [x, y] = c(t);
    const [xa, ya] = c(Math.max(0, t - 0.01));
    const [xb, yb] = c(Math.min(1, t + 0.01));
    const l = Math.hypot(xb - xa, yb - ya) || 1;
    const nx = -(yb - ya) / l;
    const ny = (xb - xa) / l;
    const ww = w(t);
    if (ww < 0.05) { izq.push([x, y]); continue; }
    izq.push([x + nx * ww, y + ny * ww]);
    der.push([x - nx * ww, y - ny * ww]);
  }
  return suave([...izq, ...der.reverse()]);
}
const bez = (a, b, c, d) => (t) => {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
};

// Grumo de granos: óvalo de borde festoneado.
function grumo(cx, cy, rx, ry, giro, n) {
  const c = Math.cos(rad(giro));
  const s = Math.sin(rad(giro));
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = (2 * Math.PI * i) / n;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    pts.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    const rr = r2(Math.hypot(x2 - x1, y2 - y1) * 0.56);
    d += `A${rr} ${rr} 0 0 1 ${r2(x2)} ${r2(y2)}`;
  }
  return `${d}Z`;
}

// Estrella (cáliz) de 5 puntas; `mas` la ensancha para abrir su hueco alrededor.
function estrella(cx, cy, R, r, sy, mas = 0) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = rad(18 + i * 36);
    const k = i % 2 ? r : R;
    const x = cx + Math.cos(a) * k;
    const y = cy + Math.sin(a) * k * sy;
    const l = Math.hypot(x - cx, y - cy) || 1;
    const e = i % 2 ? mas * 0.7 : mas * 1.4;
    pts.push([x + ((x - cx) / l) * e, y + ((y - cy) / l) * e]);
  }
  return `M${pts.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}Z`;
}

// Rombos de la piña dentro de un óvalo.
function rombos(cx, cy, rx, ry, hw, hh, dx, dy) {
  let d = '';
  for (let fila = -6; fila <= 6; fila += 1) {
    const y = cy + fila * dy;
    for (let col = -6; col <= 6; col += 1) {
      const x = cx + col * dx + (fila % 2 ? dx / 2 : 0);
      const ok = [[x - hw, y], [x + hw, y], [x, y - hh], [x, y + hh]]
        .every(([px, py]) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1);
      if (ok) d += `M${r2(x)} ${r2(y - hh)}L${r2(x + hw)} ${r2(y)}L${r2(x)} ${r2(y + hh)}L${r2(x - hw)} ${r2(y)}Z`;
    }
  }
  return d;
}

// ─── Piezas calculadas ──────────────────────────────────────────────────────────────────────────────────────────
const PAPA_A = bulto(12, 11.4, 10.2, 7, -22, [1, 0.96, 1.03, 0.95, 1, 1.05, 0.97, 1.02, 0.94, 1.04]);
const PAPA_B = bulto(20.8, 23.2, 9, 6.2, 14, [1.04, 0.97, 1.02, 0.94, 1.03, 0.98, 1.05, 0.95]);

const YUCA_RAIZ = (x, y, ang, largo, w) => {
  const dx = Math.sin(rad(ang));
  const dy = Math.cos(rad(ang));
  const fin = [x + dx * largo, y + dy * largo];
  const c1 = [x + dx * largo * 0.35, y + dy * largo * 0.35];
  const c2 = [x + dx * largo * 0.7, y + dy * largo * 0.7];
  return fusiforme(bez([x, y], c1, c2, fin), (t) => w * Math.sqrt(Math.min(1, 0.4 + t / 0.1)) * (1 - t ** 1.8) ** 0.8, 22);
};

const BATATA_A = fusiforme(bez([2.4, 21], [11.4, 18], [20.4, 15], [29.4, 12]), (t) => 7.2 * Math.sin(Math.PI * t) ** 0.62 * (1 + 0.05 * Math.sin(t * 21)), 26);

const AJI_C = bez([21.4, 9.6], [24.8, 16.4], [21, 25.6], [8.6, 28.6]);
const AJI = fusiforme(AJI_C, (t) => 3.7 * (1 - t ** 1.7) * (t < 0.05 ? 0.85 + t * 3 : 1), 22);

const TOMATE_C = [16, 13.6, 6.2, 2.1, 0.55];

const QUIN = [
  [16, 12.6, 2.4, 5.6, 0],
  [12.4, 14.4, 2.8, 4.2, -28], [19.6, 14.8, 2.8, 4.2, 28],
  [16, 5.4, 2.4, 3.6, 0],
  [13.2, 9.4, 2.5, 3.8, -24], [18.8, 9.8, 2.5, 3.8, 24],
  [13.2, 19.4, 2.4, 3.4, -36], [18.8, 19.8, 2.4, 3.4, 36],
];
const QUIN_G = (pts) => pts.map(([x, y]) => ov(x, y, 0.55)).join('');

export const DIBUJOS = {
  papa: {
    n: 'Papa', g: 'cultivo',
    p: [PAPA_A, PAPA_B],
    h: ov(8.4, 10.4, 1.05) + ov(14.6, 8.4, 0.95) + ov(15.4, 14, 1),
    d: ov(17.4, 21.6, 1) + ov(23.6, 22.6, 1) + ov(20, 25.6, 0.9),
    t: tallas([5.4, 13.8, 9.6, 16.4, 0.6, 0.8]),
    t1: tallas([14.4, 24.6, 19, 27.6, 0.6, 0.8]),
  },
  yuca: {
    n: 'Yuca', g: 'cultivo',
    // La raíz de delante va encima: su contorno ensanchado abre la raya clara sobre las de detrás (evenodd).
    p: [
      YUCA_RAIZ(13.2, 11, -31, 17.6, 2.7) + YUCA_RAIZ(18.8, 11, 31, 17.6, 2.7) + YUCA_RAIZ(16, 11.4, 0, 19.2, 3),
      YUCA_RAIZ(16, 11.4, 0, 19.2, 2.1),
      'M13.6 4.4L18.4 2.6V5.6L18.8 6.6L18.4 7.6V12.2H13.6V7.6L13.2 6.6L13.6 5.6Z',
    ],
    h: tallas([6.4, 18.6, 9.8, 20.6, 0, 1], [22.2, 20.6, 25.6, 18.6, 0, 1]),
    d: tallas([14.4, 19.4, 17.6, 19.4, 0, 0.9]),
    t: tallas([9, 15.4, 11.3, 16.8, 0, 0.6], [20.7, 16.8, 23, 15.4, 0, 0.6]),
    t1: tallas([14.8, 24.4, 17.2, 24.4, 0, 0.6]),
  },
  batata: {
    n: 'Batata', g: 'cultivo',
    p: [BATATA_A],
    h: ov(9.6, 17, 0.95) + ov(15.6, 13.6, 0.95) + ov(14.2, 19.4, 0.9) + ov(21.4, 14.6, 0.95) + ov(19.6, 19.2, 0.85),
    t: tallas([6.4, 17.2, 12.4, 12.8, -0.8, 0.8], [17.4, 10.2, 24, 9.6, -0.6, 0.7], [11, 22.6, 18.4, 21.8, 0.6, 0.7]),
    l: 'M2.6 21C1.8 22 1.4 23.4 1.4 25M29.2 12C30 11.4 30.4 10.4 30.6 9.2',
  },
  citrico: {
    n: 'Cítricos', g: 'cultivo',
    p: [
      ov(16, 19, 10.6),
      hoja(16.8, 7.4, 60, 9.4, 2.3),
      hoja(15.2, 7.4, -56, 8.4, 2.1),
    ],
    t: tallas([9.4, 14.4, 8.6, 22, -1.2, 1.2])
      + [[13, 12.6], [17.6, 12], [21.6, 14.4], [12.4, 17], [16.6, 16.4], [21, 18.6], [24, 21.4], [12, 21.6], [16.2, 21],
        [20, 23.4], [14, 25.6], [18.4, 26.6], [23, 25.6]].map(([x, y]) => ov(x, y, 0.55)).join(''),
    t1: tallas([18, 6.4, 23, 3.6, 0.3, 0.6]),
    l: 'M16 8.6V4.6',
  },
  aguacate: {
    n: 'Aguacate', g: 'cultivo',
    p: [
      'M16 2.6C19.6 2.6 21 5.4 21.6 9C22 11.6 24.6 14 25.4 17.6C26.6 23.6 22.4 29.4 16 29.4C9.6 29.4 5.4 23.6 6.6 17.6C7.4 14 10 11.6 10.4 9C11 5.4 12.4 2.6 16 2.6Z',
      ov(16, 19.6, 4.6, 4.9),
    ],
    h: 'M16 5C18.1 5 19 6.7 19.4 9.4C19.8 12.2 22.3 14.6 23 18C23.9 22.8 20.7 27.1 16 27.1C11.3 27.1 8.1 22.8 9 18C9.7 14.6 12.2 12.2 12.6 9.4C13 6.7 13.9 5 16 5Z',
    t1: talla(13.2, 18, 15, 15.6, 0.3, 1),
  },
  mango: {
    n: 'Mango', g: 'cultivo',
    p: [
      bulto(15, 19.8, 12, 8.6, -40, [1.02, 1, 0.9, 0.8, 0.86, 0.98, 1.08, 1, 1, 1, 1, 1.02]),
      hoja(25.6, 8.6, -64, 11.6, 2.3),
    ],
    t: tallas([7.4, 21, 12, 13.6, 1, 1.2]),
    t1: tallas([24, 8, 15.6, 4.4, 0.4, 0.6]),
    l: 'M23.8 12.2C24.6 10.8 25.4 9.8 26.8 8.6',
  },
  pina: {
    n: 'Piña', g: 'cultivo',
    p: [
      ov(16, 21.6, 7.8, 8.8),
      hoja(16, 14.4, 0, 12.6, 1.7) + hoja(14.8, 14.6, -58, 8.6, 1.4) + hoja(17.2, 14.6, 58, 8.6, 1.4),
      hoja(15.4, 14.2, -27, 11, 1.6) + hoja(16.6, 14.2, 27, 11, 1.6),
    ],
    h: rombos(16, 21.6, 6.6, 7.6, 1.6, 1.45, 4.2, 3.2),
  },
  sandia: {
    n: 'Sandía', g: 'cultivo',
    p: ['M2 9.4A14 14 0 0 0 30 9.4Z'],
    h: 'M4.4 10.6A11.6 11.6 0 0 0 27.6 10.6H26.4A10.4 10.4 0 0 1 5.6 10.6Z'
      + [[8.6, 12.8, 30], [13.6, 13.2, 10], [18.4, 13.2, -10], [23.4, 12.8, -30], [11.2, 17.4, 40], [16, 18.2, 0], [20.8, 17.4, -40]]
        .map(([x, y, a]) => ov(x, y, 0.9, 1.45, a)).join(''),
  },
  tomate: {
    n: 'Tomate', g: 'cultivo',
    p: [
      'M16 9.4C19 8 23.4 8 26.4 10.4C29.4 12.8 30.2 17.4 29.4 21C28.4 25.8 23.4 29.2 16 29.2C8.6 29.2 3.6 25.8 2.6 21C1.8 17.4 2.6 12.8 5.6 10.4C8.6 8 13 8 16 9.4Z',
      estrella(...TOMATE_C),
    ],
    h: estrella(...TOMATE_C, 1.2),
    t: tallas([6.4, 15, 6.4, 23.6, -1, 1.1], [25.6, 15, 25.6, 23.6, 1, 1.1]),
    l: 'M16 13V8.4C16 7 16.8 5.8 18.4 5.2',
  },
  aji: {
    n: 'Ají', g: 'cultivo',
    p: [
      AJI,
      'M16.6 9C17.6 6.6 19.8 5.6 22.2 6C24 6.4 25.4 7.4 26.2 9C24.4 8.6 23.4 9.2 22.6 10C21.4 8.8 19 8.4 16.6 9Z',
    ],
    t: tallas([22, 13, 21.4, 21, 0.8, 1], [17.6, 25, 11.6, 26.8, 0.4, 0.7]),
    l: 'M21.6 6.2C21.4 4.4 20.4 3 18.6 2.2',
  },
  cebolla: {
    n: 'Cebolla', g: 'cultivo',
    p: ['M16 2C16.4 6 18.4 8.4 21.4 10.4C25.6 13.2 28.2 16.4 27.8 20.4C27.4 24.4 23 26.8 16 26.8C9 26.8 4.6 24.4 4.2 20.4C3.8 16.4 6.4 13.2 10.6 10.4C13.6 8.4 15.6 6 16 2Z'],
    h: tallas([15, 10.6, 10, 24.6, -2.2, 1.1], [16, 10.4, 16, 25.2, 0, 1.1], [17, 10.6, 22, 24.6, 2.2, 1.1]),
    l: 'M16 27V30.4M13 26.8L11.2 29.8M19 26.8L20.8 29.8M10.4 26.2L7.8 28.4M21.6 26.2L24.2 28.4',
  },
  calabaza: {
    n: 'Calabaza', g: 'cultivo',
    p: [
      'M16 10.6C18.6 9 21.6 9.6 22.6 11.6C26.4 10.4 29.6 14 29.6 19.4C29.6 24.8 26.4 28.4 22.4 28C20.8 29.6 18 30 16 28.8C14 30 11.2 29.6 9.6 28C5.6 28.4 2.4 24.8 2.4 19.4C2.4 14 5.6 10.4 9.4 11.6C10.4 9.6 13.4 9 16 10.6Z',
      'M14.4 11C14.6 7.8 15.4 5.2 17 3L19.6 4C18.2 6.2 17.6 8.6 17.6 11Z',
    ],
    h: tallas([9.4, 13, 9.6, 27, 1.6, 1.2], [16, 12.6, 16, 27.8, 0, 1.2], [22.6, 13, 22.4, 27, -1.6, 1.2]),
    t: tallas([5.4, 15, 5.4, 24, 0.8, 0.8], [12.6, 14, 12.8, 26, 0.4, 0.7], [19.4, 14, 19.2, 26, -0.4, 0.7], [26.6, 15, 26.6, 24, -0.8, 0.8]),
  },
  fresa: {
    n: 'Fresa', g: 'cultivo',
    p: [
      'M16 29.6C11 28 5.6 22 5 16C4.6 12.4 7.4 10.2 10.6 10.6C12.6 10.8 14.4 11.4 16 11.4C17.6 11.4 19.4 10.8 21.4 10.6C24.6 10.2 27.4 12.4 27 16C26.4 22 21 28 16 29.6Z',
      hoja(15.4, 9, -78, 8, 1.7) + hoja(16.6, 9, 78, 8, 1.7) + hoja(16, 9, -36, 6, 1.5) + hoja(16, 9, 36, 6, 1.5),
    ],
    h: [[9.6, 14.6], [14, 15], [18, 15], [22.4, 14.6], [11.6, 19], [16, 19.4], [20.4, 19], [13.6, 23.4], [18.4, 23.4], [16, 26.8]]
      .map(([x, y]) => ov(x, y, 0.75, 1.1)).join(''),
    l: 'M16 9.4V2.6',
  },
  nuez: {
    n: 'Nuez', g: 'cultivo',
    p: [bulto(16, 17, 11.6, 11.8, 0, [1, 1.03, 0.98, 1.03, 0.97, 1.04, 0.98, 1.03, 0.97, 1.03, 0.98, 1.04, 0.97, 1.03, 0.97, 1.03]),
      'M14.4 6.4C14.8 4.6 15.4 3.2 16 1.6C16.6 3.2 17.2 4.6 17.6 6.4Z'],
    h: tallas([16, 6.4, 16, 28, 0, 1.3],
      [7.6, 11.6, 12.8, 11, 0.9, 1.3], [6.4, 16.6, 13.2, 17, -0.9, 1.3], [7.6, 22, 12.8, 23, 0.9, 1.3],
      [24.4, 11.6, 19.2, 11, -0.9, 1.3], [25.6, 16.6, 18.8, 17, 0.9, 1.3], [24.4, 22, 19.2, 23, -0.9, 1.3]),
    t: tallas([10.4, 7.6, 13.4, 8.2, -0.4, 0.7], [10.6, 26.2, 13.6, 26.8, 0.4, 0.7], [21.6, 7.6, 18.6, 8.2, 0.4, 0.7], [21.4, 26.2, 18.4, 26.8, -0.4, 0.7]),
  },
  quinua: {
    n: 'Quinua', g: 'cultivo',
    p: [
      ...QUIN.map((a) => grumo(...a, 15)),
      hoja(15.4, 28, -56, 8.2, 2.2) + hoja(16.6, 25.4, 56, 7.4, 2),
    ],
    h: QUIN_G([[16, 8.6], [15.2, 11.4], [16.8, 13.8], [15.4, 16.4]]),
    t: QUIN_G([[16.6, 10.2], [15.2, 14.8], [16.6, 17]]),
    d: QUIN_G([[12, 12], [13, 14.8], [11.6, 16.8]]),
    d2: QUIN_G([[20, 12.4], [19, 15.2], [20.4, 17.2]]),
    l: 'M16 30.4V18',
  },
};
