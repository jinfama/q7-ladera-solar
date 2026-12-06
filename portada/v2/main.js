/* Portada v3 del Atlas Agrario de América Latina (1-dic-2026).
 *
 * Una lámina de atlas impreso: el contorno de los 19 países se dibuja de sur a norte sobre el papel, el mapa se
 * inclina hasta quedar en diagonal como una maqueta de cartón y, sobre él, cada tema del índice se cuenta con su
 * propia infografía:
 *   Cultivos  un disco de cartón sobre cada país (área proporcional a las toneladas producidas).
 *   Ganado    mapa de puntos (cada punto, un número fijo de cabezas, del color de su especie).
 *   Tierra    cada país relleno, de sur a norte, con la parte de su superficie que ocupa cada uso del suelo.
 *   Comercio  líneas que salen de cada país hacia su fila del ranking (grosor: toneladas exportadas) y el país teñido
 *             según su balanza.
 * Al lado, el año, las cifras de la región y el ranking vivo; abajo, la línea del tiempo con la curva regional.
 *
 * Honestidad (regla de Juan: nada inventado): todo número que se ve sale de data/*.json, cuyos nombres da
 * data/metadata.json. Si un país no tiene dato en un año, no se pinta nada suyo: se raya como «sin dato», nunca es un
 * cero. Entre dos años con dato las formas pasan de uno a otro sin saltos; la cifra que se lee es la del año entero.
 */
/* Idioma de la portada (1-dic-2026: «quiero versión española e inglesa»).
 * La portada no es módulo ES, así que repite la regla de js/i18n.js: ?lang=es|en en la dirección; si no viene, el
 * último elegido (localStorage 'atlas_lang'); si no, español. Al venir por ?lang se guarda. La clave de cada texto
 * es el propio texto en español; el diccionario inglés está en portada/v2/i18n_en.js (window.ATLAS_EN). Si falta una
 * traducción sale el español y, en inglés, queda apuntada en window.__i18nFaltan (para las pruebas). */
(function () {
  "use strict";
  var IDIOMAS = ["es", "en"], lang = "es";
  try {
    var q = new URLSearchParams(location.search).get("lang"), g = null;
    if (IDIOMAS.indexOf(q) >= 0) {
      lang = q;
      try { localStorage.setItem("atlas_lang", q); } catch (e) { /* sin localStorage */ }
    } else {
      g = localStorage.getItem("atlas_lang");
      if (IDIOMAS.indexOf(g) >= 0) lang = g;
    }
  } catch (e) { /* español */ }
  var EN = lang === "en", DICT = window.ATLAS_EN || {}, faltan = new Set();
  if (EN) window.__i18nFaltan = faltan;
  function rellena(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
  }
  var tiene = function (k) { return Object.prototype.hasOwnProperty.call(DICT, k); };
  // Traduce un texto español; con vars rellena {clave} (igual que t() de js/i18n.js).
  function t(es, vars) {
    if (es == null) return "";
    var s = String(es);
    if (!EN || !s.trim()) return rellena(s, vars);
    var en = tiene(s) ? DICT[s] : tiene(s.trim()) ? DICT[s.trim()] : null;
    if (en == null) { faltan.add(s); return rellena(s, vars); }
    return rellena(en, vars);
  }
  // HTML estático: data-t (texto), data-en (inglés directo), data-t-aria, data-t-content.
  function traducirDOM() {
    document.documentElement.lang = lang;
    if (!EN) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-en]"), function (e) { e.textContent = e.getAttribute("data-en"); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-t]"), function (e) {
      e.textContent = t(e.getAttribute("data-t") || e.textContent.trim());
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-t-aria]"), function (e) {
      e.setAttribute("aria-label", t(e.getAttribute("data-t-aria")));
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-t-content]"), function (e) {
      e.setAttribute("content", t(e.getAttribute("data-t-content")));
    });
  }
  // Los enlaces al visor llevan el idioma (lang=xx en la query, antes del #hash).
  function conLang(href) {
    var i = href.indexOf("#"), a = i < 0 ? href : href.slice(0, i), h = i < 0 ? "" : href.slice(i);
    a = a.replace(/([?&])lang=[^&]*&?/, "$1").replace(/[?&]$/, "");
    return a + (a.indexOf("?") < 0 ? "?" : "&") + "lang=" + lang + h;
  }
  function cambiarIdioma(l) {
    if (IDIOMAS.indexOf(l) < 0 || l === lang) return;
    try { localStorage.setItem("atlas_lang", l); } catch (e) { /* nada */ }
    var u = new URL(location.href);
    u.searchParams.set("lang", l);
    location.href = u.toString();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-lang]");
    if (b) { e.preventDefault(); cambiarIdioma(b.getAttribute("data-lang")); }
  });
  traducirDOM();
  Array.prototype.forEach.call(document.querySelectorAll("[data-lang]"), function (b) {
    var on = b.getAttribute("data-lang") === lang;
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="visor.html"]'), function (a) {
    a.setAttribute("href", conLang(a.getAttribute("href")));
  });
  window.ATLAS_I18N = { LANG: lang, EN: EN, LOCALE: EN ? "en-GB" : "es-ES", t: t, conLang: conLang };
})();

(function () {
  "use strict";
  var I18N = window.ATLAS_I18N, t = I18N.t, EN = I18N.EN, LOCALE = I18N.LOCALE;

  // =====================================================================================================
  // Temas del índice. `cat` e `ind` son los del visor (js/export-share.js lee #cat=…&ind=…&year=…&t=ISO3).
  // =====================================================================================================
  var TEMAS = [
    { id: "cultivos", cat: "agriculture", ind: "production", num: "01", titulo: "Cultivos", forma: "mosaico",
      campo: "production", unidad: "t", que: "Producción agrícola, todos los cultivos",
      sub: "Producción por cultivo, en toneladas",
      figura: "Cada país, teselado en partes iguales de sus toneladas; el color de cada tesela, el cultivo. Dice qué se cultiva, no dónde ni cuánto: cuánto, en el ranking.",
      rankTit: "Por país, en toneladas", curva: "Producción de los {n} países" },
    { id: "tierra", cat: "landuse", ind: "land_area", num: "02", titulo: "Tierra", forma: "bandas",
      campo: "total_land", unidad: "km²", que: "Superficie por usos del suelo",
      sub: "Usos del suelo, en % de la superficie de cada país",
      figura: "Cada país se rellena, de sur a norte, con la parte de su superficie que ocupa cada uso: dice cuánto, no dónde.",
      rankTit: "Por país, ordenados por tierra de cultivo", curva: "Tierra de cultivo, % de la superficie de los {n} países" },
    { id: "ganado", cat: "livestock", ind: "heads", num: "03", titulo: "Ganado", forma: "puntos",
      campo: "heads", unidad: "cabezas", que: "Cabezas de ganado, todas las especies",
      sub: "Cabezas de ganado, especie a especie",
      figura: "Cada punto, {u} cabezas, del color de su especie. Los puntos se reparten por igual dentro de cada país: dicen cuántas, no dónde.",
      rankTit: "Por país, en cabezas", curva: "Cabezas de los {n} países" },
    { id: "comercio", cat: "trade", ind: "exports", num: "04", titulo: "Comercio", forma: "flujos",
      campo: "exports", unidad: "t", que: "Exportaciones agrarias",
      sub: "Exportaciones e importaciones agrarias, en toneladas",
      figura: "Cada línea sale de un país hacia su fila; su grosor, las toneladas exportadas. El tono del país, su balanza.",
      figuraMovil: "El tono de cada país es su balanza: ocre si exporta más de lo que importa; azul, al revés.",
      rankTit: "Por país: ← importa · exporta →", curva: "Exportaciones de los {n} países",
      curvaCon: "Exportaciones de los {n} países con dato" }
  ];
  // Cultivos de agriculture.json (topItems de cada país: sus 20 mayores) agrupados para el mosaico. Lo que no casa
  // con ningún grupo, y el resto hasta el total del país (lo que no está entre sus 20 mayores), va a «Otros».
  var CULTIVOS = [
    { id: "cana", nombre: "Caña y remolacha", color: "#7d8a5c", re: /^(sugar cane|sugar beet)/i },
    { id: "cereales", nombre: "Cereales", color: "#e0a537", re: /^(maize|green corn|rice|wheat|sorghum|barley|oats|rye|millet|triticale|buckwheat|quinoa|cereals)/i },
    { id: "oleag", nombre: "Soja y oleaginosas", color: "#8c3a1d", re: /^(soya|oil palm|sunflower|rape|linseed|groundnut|coconut|seed cotton|olives|sesame|castor)/i },
    { id: "frutas", nombre: "Frutas", color: "#c0552e", re: /^(oranges|bananas|plantains|pineapples|mangoes|watermelons|lemons|avocados|papayas|tangerines|other fruits|cantaloupes|grapes|apples|other tropical|pomelos|cherries|plums|peaches|pears|kiwi|other citrus|strawberries|figs|dates|apricots)/i },
    { id: "raices", nombre: "Raíces y tubérculos", color: "#a5739b", re: /^(potatoes|cassava|sweet potatoes|yams|yautia|taro|roots and tubers)/i },
    { id: "hortalizas", nombre: "Hortalizas y legumbres", color: "#4f7f8c", re: /^(tomatoes|onions|other vegetables|beans|cabbages|pumpkins|cucumbers|chillies|cauliflowers|carrots|lettuce|garlic|peas|lentils|chick peas|broad beans|eggplants|spinach|green garlic|leeks|artichokes|asparagus)/i },
    { id: "otros", nombre: "Café, cacao y otros", color: "#b8a98f", re: null }
  ];
  // Especies de livestock.json agrupadas para los puntos. Lo que no está aquí va a «Otras especies».
  var GRUPOS = [
    { id: "vacuno", nombre: "Vacuno y búfalo", color: "#c0552e", especies: ["Cattle", "Buffaloes"] },
    { id: "aves", nombre: "Aves", color: "#e0a537", especies: ["Chickens, broilers", "Chickens, layers", "Ducks", "Geese", "Turkeys"] },
    { id: "porcino", nombre: "Porcino", color: "#a5739b", especies: ["Pigs"] },
    { id: "ovino", nombre: "Ovino y caprino", color: "#6f7d4c", especies: ["Sheep", "Goats"] },
    { id: "equidos", nombre: "Équidos", color: "#4f7f8c", especies: ["Horses", "Asses", "Mules"] },
    { id: "otros", nombre: "Otras especies", color: "#3d2a1b", especies: null }
  ];
  // Textos visibles en el idioma elegido (la clave es el español de arriba; en español no cambia nada).
  TEMAS.forEach(function (T) {
    ["titulo", "que", "sub", "figura", "figuraMovil", "rankTit", "curva", "curvaCon"].forEach(function (k) { if (T[k]) T[k] = t(T[k]); });
  });
  CULTIVOS.forEach(function (g) { g.nombre = t(g.nombre); });
  GRUPOS.forEach(function (g) { g.nombre = t(g.nombre); });
  // Colores de los usos del suelo (los nombres salen de landuse.json → items).
  var USO_COLOR = { cropland: "#d39a2c", pasture: "#c4b86a", forest: "#5d6c43", other_natural: "#a8b296", urban: "#20150d" };
  var USO_COLOR_RESTO = ["#8c3a1d", "#4f7f8c", "#b98fb0"];
  var COBERTURA_MIN = 0.5;                       // un año entra si tiene dato al menos la mitad de los países
  var GEO = "data/latam.topo.json", MUNDO = "data/world-110m.json", META = "data/metadata.json";
  var SEG_POR_SIGLO = 9;
  var ROTULADOS = ["MEX", "CUB", "GTM", "HND", "NIC", "COL", "VEN", "ECU", "PER", "BRA", "BOL", "PRY", "CHL", "ARG", "URY"];
  var ROTULADOS_MOVIL = ["MEX", "COL", "PER", "BRA", "ARG", "CHL"];
  var DIST = 1750;
  var CAM_FINAL = { yaw: -26, pitch: 46, grueso: 13 }, CAM_FINAL_MOVIL = { yaw: -18, pitch: 40, grueso: 10 };
  // Entrada (ms desde que está la geometría): el contorno se dibuja de sur a norte con el continente boca abajo
  // (Argentina arriba), se rellena, gira en el plano hasta su orientación (media vuelta), se inclina hasta la
  // diagonal y crecen las formas del tema.
  var T_DIBUJO = 2400, T_RELLENO0 = 2100, T_RELLENO = 900, T_VUELTA0 = 2550, T_VUELTA = 1500,
      T_GIRO0 = 4050, T_GIRO = 1700, T_CRECE = 5600, YAW_INICIO = 180;

  // Misma condición que la maqueta apilada de style.css (móvil y tableta en vertical).
  var MEDIA_MOVIL = window.matchMedia ? window.matchMedia("(max-width: 700px), (max-width: 1024px) and (orientation: portrait)") : null;
  var raiz = document.documentElement;
  var quieta = raiz.classList.contains("quieta");
  var $ = function (id) { return document.getElementById(id); };
  var lamina = document.querySelector(".lamina");
  var lienzo = $("lienzo"), ctx = lienzo.getContext("2d");
  var base = document.createElement("canvas"), bctx = base.getContext("2d");
  var rotulos = $("rotulos"), ficha = $("ficha"), panel = $("panel"), filasEl = $("filas");
  var anioEl = $("anio"), figuraEl = $("figura"), leyendaEl = $("leyenda"), claveEl = $("clave");
  var detalleEl = $("detalle"), rankingEl = $("ranking"), rankingTit = $("rankingTit");
  var pista = $("pista"), mango = $("mango"), mangoTxt = $("mangoTxt"), marcasEl = $("marcas"), curvaEl = $("curva");
  var curvaPie = $("curvaPie"), playBtn = $("play"), playIco = $("playIco"), indiceEl = $("indice");
  var paraleloEl = $("paralelo"), paraleloTxt = $("paraleloTxt"), huecoEl = $("huecoMapa");
  var temasEl = document.querySelector(".temas"), entrarEl = $("entrar");

  // ---------- Estado ----------
  var S = {
    W: 0, H: 0, dpr: 1, movil: false,
    hueco: null, rectPanel: null, rectTiempo: null, rectFilas: null,
    vars: {}, orden: [], activa: null,
    t: 1900, tocando: false,
    inicio: Infinity,           // momento en que crecen las formas del tema
    t0: 0,                      // inicio de la entrada
    intro: !quieta,             // la entrada aún corre
    datos: false,               // los ficheros de datos ya están
    hover: null, foco: null,
    camAnim: null, sucio: true,
    meta: null
  };
  var K = { yaw: 0, pitch: 0, escala: 1, cx: 0, cy: 0, grueso: 0, cY: 1, sY: 0, cP: 1, sP: 0 };
  var CAM_BASE = null;          // cámara de reposo (toda la región)
  var paises = [], porIso = {}, contexto = [], reticula = [], proy = null, Ymin = 0, Ymax = 0;
  var rotulo = {}, filas = {}, trama = null;

  // =====================================================================================================
  // Números (1.234,5 en español; 1,234.5 en inglés)
  // =====================================================================================================
  var SEP_MIL = EN ? "," : ".", SEP_DEC = EN ? "." : ",";
  function agrupa(n, dec) {
    var s = Math.abs(n).toFixed(dec), p = s.split(".");
    var ent = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, SEP_MIL);
    return (n < 0 ? "−" : "") + ent + (p[1] && +p[1] ? SEP_DEC + p[1].replace(/0+$/, "") : "");
  }
  function cifra(v, unidad) {
    if (v == null || !isFinite(v)) return null;
    var a = Math.abs(v);
    if (a >= 1e6) {
      var x = v / 1e6, d = Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2;
      return agrupa(x, d) + " " + t("millones de") + " " + t(unidad);
    }
    return agrupa(Math.round(v), 0) + " " + t(unidad);
  }
  function compacto(v) {
    if (v == null || !isFinite(v)) return "";
    var a = Math.abs(v);
    if (a >= 1e6) { var x = v / 1e6; return agrupa(x, Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2) + " M"; }
    if (a >= 1e3) return agrupa(v / 1e3, a >= 1e5 ? 0 : 1) + t(" mil");
    return agrupa(Math.round(v), 0);
  }
  function pct(x) {
    if (x == null || !isFinite(x)) return "";
    var p = x * 100;
    return agrupa(p, p < 10 ? 1 : 0) + (EN ? "%" : " %");
  }
  function mezcla(h1, h2, f) {
    var a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
    var r = Math.round(((a >> 16) & 255) * (1 - f) + ((b >> 16) & 255) * f);
    var g = Math.round(((a >> 8) & 255) * (1 - f) + ((b >> 8) & 255) * f);
    var bl = Math.round((a & 255) * (1 - f) + (b & 255) * f);
    return "rgb(" + r + "," + g + "," + bl + ")";
  }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  var clamp01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  function suave(x) { return 1 - Math.pow(1 - x, 3); }
  function enOut(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  // =====================================================================================================
  // Datos
  // =====================================================================================================
  function json(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); });
  }
  function num(v) { return (typeof v === "number" && isFinite(v)) ? v : null; }
  function preparaTema(tema, d) {
    if (!d || !Array.isArray(d.years) || !d.countries) return null;
    var years = d.years, n = years.length;
    var V = { tema: tema, years: years, isos: [], nombres: {}, serie: {}, est: {}, extra: {} };
    // Comercio con la regla «0 o NA» (trade.json con primer_anio_fuente): antes del primer año con fuente no hay dato
    // (null, nunca 0); el agregado de America Latina trae cuantos paises suma cada año (exports_n) y n_paises.
    if (tema.forma === "flujos" && d.primer_anio_fuente) {
      V.nuevo = true;
      var la = d.regions && d.regions.latin_america && d.regions.latin_america.totals;
      if (la && Array.isArray(la.exports_n) && la.exports_n.length === n && la.n_paises > 0) { V.nExp = la.exports_n; V.nTot = la.n_paises; }
    }
    function serieDe(c, campo) {
      var a = c && c.totals && c.totals[campo];
      return Array.isArray(a) && a.length === n ? a.map(num) : null;
    }
    if (tema.forma === "bandas") {
      if (!Array.isArray(d.items) || !d.items.length) return null;
      V.usos = d.items.map(function (it, k) {
        return { code: it.code, nombre: t(it.name || it.code), color: USO_COLOR[it.code] || USO_COLOR_RESTO[k % 3] };
      });
    }
    if (tema.forma === "mosaico") {
      V.grupos = CULTIVOS.map(function (g) { return { id: g.id, nombre: g.nombre, color: g.color, re: g.re }; });
    }
    if (tema.forma === "puntos") {
      var todas = Array.isArray(d.species) ? d.species : [];
      var asignadas = {};
      V.grupos = GRUPOS.map(function (g) {
        var esp = g.especies ? g.especies.slice() : todas.filter(function (s) { return !asignadas[s]; });
        esp.forEach(function (s) { asignadas[s] = 1; });
        return { id: g.id, nombre: g.nombre, color: g.color, especies: esp };
      });
    }
    Object.keys(d.countries).forEach(function (iso) {
      var c = d.countries[iso], s = null;
      if (tema.forma === "bandas") {
        var partes = {}, ok = true;
        V.usos.forEach(function (u) { var x = serieDe(c, u.code); if (!x) ok = false; partes[u.code] = x; });
        if (!ok) return;
        // Total = suma de los usos, solo si están todos (como total_land en metadata.json).
        s = years.map(function (_, i) {
          var t = 0;
          for (var k = 0; k < V.usos.length; k++) { var v = partes[V.usos[k].code][i]; if (v == null) return null; t += v; }
          return t > 0 ? t : null;
        });
        V.extra[iso] = partes;
      } else if (tema.forma === "mosaico") {
        // Toneladas por grupo de cultivo: la suma de sus cultivos entre los 20 mayores del país; a «otros», los que
        // no casan con ningún grupo y el resto hasta el total del país (si el total viene, nunca negativo).
        s = serieDe(c, "production");
        var items = Array.isArray(c.topItems) ? c.topItems : [];
        var nG = V.grupos.length, gOtros = nG - 1;
        var porG = V.grupos.map(function () { return years.map(function () { return null; }); });
        items.forEach(function (it) {
          var a = it && Array.isArray(it.production) && it.production.length === n ? it.production : null;
          if (!a) return;
          var k = gOtros;
          for (var q = 0; q < gOtros; q++) if (V.grupos[q].re.test(it.name || "")) { k = q; break; }
          for (var i = 0; i < n; i++) { var v = num(a[i]); if (v != null) porG[k][i] = (porG[k][i] || 0) + v; }
        });
        if (s) for (var i2 = 0; i2 < n; i2++) {
          if (s[i2] == null) { porG.forEach(function (g) { g[i2] = null; }); continue; }
          var suma = 0; porG.forEach(function (g) { suma += g[i2] || 0; });
          porG[gOtros][i2] = (porG[gOtros][i2] || 0) + Math.max(0, s[i2] - suma);
        }
        V.extra[iso] = porG;
      } else if (tema.forma === "puntos") {
        s = serieDe(c, "heads");
        var bs = c.bySpecies || {};
        V.extra[iso] = V.grupos.map(function (g) {
          return years.map(function (_, i) {
            var t = 0, hay = false;
            g.especies.forEach(function (sp) {
              var h = bs[sp] && bs[sp].heads, v = Array.isArray(h) ? num(h[i]) : null;
              if (v != null) { t += v; hay = true; }
            });
            return hay ? t : null;
          });
        });
      } else if (tema.forma === "flujos") {
        s = serieDe(c, "exports");
        V.extra[iso] = { imports: serieDe(c, "imports") };
      } else {
        s = serieDe(c, tema.campo);
      }
      if (!s || !s.some(function (v) { return v != null; })) return;
      V.serie[iso] = s; V.isos.push(iso); V.nombres[iso] = t(c.name || iso);
      var e = c.totals && c.totals[tema.campo + "_est"];
      if (Array.isArray(e) && e.length === n) V.est[iso] = e;
    });
    if (!V.isos.length) return null;
    var minimo = V.nuevo ? 1 : Math.max(1, Math.ceil(V.isos.length * COBERTURA_MIN)), i0 = -1, i1 = -1;
    for (var i = 0; i < n; i++) {
      var k = 0;
      for (var j = 0; j < V.isos.length; j++) if (V.serie[V.isos[j]][i] != null) k++;
      if (k >= minimo) { if (i0 < 0) i0 = i; i1 = i; }
    }
    if (i0 < 0 || i1 <= i0) return null;
    V.i0 = i0; V.i1 = i1; V.y0 = years[i0]; V.y1 = years[i1];
    var vmax = 0, vflujo = 0;
    V.isos.forEach(function (iso) {
      for (var i = i0; i <= i1; i++) {
        var v = V.serie[iso][i]; if (v != null && v > vmax) vmax = v;
        if (tema.forma === "flujos") {
          var m = V.extra[iso].imports ? V.extra[iso].imports[i] : null;
          vflujo = Math.max(vflujo, v || 0, m || 0);
        }
      }
    });
    if (!(vmax > 0)) return null;
    V.vmax = vmax; V.vflujo = vflujo;
    if (tema.forma === "puntos") {
      // Máximo regional de cabezas: fija cuántas cabezas vale un punto (un número redondo).
      var maxReg = 0;
      for (var i2 = i0; i2 <= i1; i2++) {
        var sReg = 0; V.isos.forEach(function (iso) { V.extra[iso].forEach(function (g) { sReg += g[i2] || 0; }); });
        maxReg = Math.max(maxReg, sReg);
      }
      V.maxReg = maxReg;
    }
    return V;
  }
  function indice(V, anio) { return anio - V.years[0]; }
  function valorIdx(arr, V, anio) {
    var i = indice(V, anio);
    return arr && i >= 0 && i < arr.length ? arr[i] : null;
  }
  // A un año fraccionario: entre dos años con dato, de uno a otro sin saltos.
  function valorEn(arr, V, t) {
    if (!arr) return null;
    var f = t - V.years[0], i = Math.floor(f), r = f - i;
    if (i < 0 || i >= arr.length) return null;
    var a = arr[i], b = i + 1 < arr.length ? arr[i + 1] : null;
    if (r < 1e-6) return a;
    if (a != null && b != null) return a + (b - a) * r;
    return r < 0.5 ? a : b;
  }
  function suma(V, anio) {
    var s = 0, n = 0;
    V.isos.forEach(function (iso) { var v = valorIdx(V.serie[iso], V, anio); if (v != null) { s += v; n++; } });
    return { s: s, n: n };
  }

  // =====================================================================================================
  // Geometría: d3 proyecta a un plano (Y hacia el norte) y la cámara propia lo inclina con perspectiva.
  // =====================================================================================================
  function anillosDe(pr, obj) {
    var anillos = [], cur = null;
    var rec = {
      moveTo: function (x, y) { cur = [x, -y]; anillos.push(cur); },
      lineTo: function (x, y) { cur.push(x, -y); },
      closePath: function () {}, arc: function () {}, rect: function () {}
    };
    d3.geoPath(pr, rec)(obj);
    return anillos.filter(function (a) { return a.length >= 6; }).map(function (a) { return Float64Array.from(a); });
  }
  function areaAnillo(a) {
    var s = 0;
    for (var i = 0, n = a.length; i < n; i += 2) { var j = (i + 2) % n; s += a[i] * a[j + 1] - a[j] * a[i + 1]; }
    return s / 2;
  }
  function dentroDe(anillos, x, y) {
    var c = false;
    for (var r = 0; r < anillos.length; r++) {
      var a = anillos[r];
      for (var i = 0, n = a.length, j = n - 2; i < n; j = i, i += 2) {
        var xi = a[i], yi = a[i + 1], xj = a[j], yj = a[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
    }
    return c;
  }
  function distBorde(a, x, y) {
    var m = Infinity;
    for (var i = 0, n = a.length, j = n - 2; i < n; j = i, i += 2) {
      var ax = a[j], ay = a[j + 1], bx = a[i], by = a[i + 1], dx = bx - ax, dy = by - ay;
      var l = dx * dx + dy * dy, u = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      var ex = ax + u * dx - x, ey = ay + u * dy - y, d = ex * ex + ey * ey;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  }
  function puntoInterior(anillos) {
    var a = anillos.reduce(function (m, r) { return Math.abs(areaAnillo(r)) > Math.abs(areaAnillo(m)) ? r : m; });
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < a.length; i += 2) {
      x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]);
    }
    var mejor = [(x0 + x1) / 2, (y0 + y1) / 2], md = -1;
    function busca(cx0, cy0, cx1, cy1, n) {
      for (var gx = 0; gx <= n; gx++) for (var gy = 0; gy <= n; gy++) {
        var x = cx0 + (cx1 - cx0) * gx / n, y = cy0 + (cy1 - cy0) * gy / n;
        if (!dentroDe([a], x, y)) continue;
        var d = distBorde(a, x, y);
        if (d > md) { md = d; mejor = [x, y]; }
      }
    }
    busca(x0, y0, x1, y1, 32);
    var px = (x1 - x0) / 32, py = (y1 - y0) / 32;
    busca(mejor[0] - px, mejor[1] - py, mejor[0] + px, mejor[1] + py, 10);
    return mejor;
  }
  function cajaDe(anillos) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    anillos.forEach(function (a) {
      for (var i = 0; i < a.length; i += 2) {
        if (a[i] < b[0]) b[0] = a[i]; if (a[i] > b[2]) b[2] = a[i];
        if (a[i + 1] < b[1]) b[1] = a[i + 1]; if (a[i + 1] > b[3]) b[3] = a[i + 1];
      }
    });
    return b;
  }
  // Reparto de la superficie a lo largo del eje sur-norte: F(y) = fracción del área al sur de y (para «Tierra»).
  function repartoNorte(p) {
    var R = 140, b = p.caja, ys = new Float64Array(R + 1), F = new Float64Array(R + 1), acc = 0;
    var dy = (b[3] - b[1]) / R;
    for (var r = 0; r <= R; r++) ys[r] = b[1] + r * dy;
    F[0] = 0;
    for (var k = 0; k < R; k++) {
      var y = b[1] + (k + 0.5) * dy, xs = [];
      p.anillos.forEach(function (a) {
        for (var i = 0, n = a.length, j = n - 2; i < n; j = i, i += 2) {
          var yi = a[i + 1], yj = a[j + 1];
          if ((yi > y) !== (yj > y)) xs.push(a[i] + (y - yi) * (a[j] - a[i]) / (yj - yi));
        }
      });
      xs.sort(function (u, v) { return u - v; });
      var w = 0;
      for (var q = 0; q + 1 < xs.length; q += 2) w += xs[q + 1] - xs[q];
      acc += w * dy; F[k + 1] = acc;
    }
    for (var m = 0; m <= R; m++) F[m] = acc > 0 ? F[m] / acc : m / R;
    p.reparto = { ys: ys, F: F };
  }
  function yDeFraccion(p, f) {
    var R = p.reparto, F = R.F, n = F.length - 1;
    if (f <= 0) return R.ys[0];
    if (f >= 1) return R.ys[n];
    var lo = 0, hi = n;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (F[m] < f) lo = m; else hi = m; }
    var d = F[hi] - F[lo], r = d > 0 ? (f - F[lo]) / d : 0;
    return R.ys[lo] + (R.ys[hi] - R.ys[lo]) * r;
  }
  // Puntos repartidos con una secuencia de baja discrepancia (R2), uno por grupo y país; siempre los mismos.
  function puntosDe(p, g, n) {
    p.puntos = p.puntos || {};
    var lista = p.puntos[g] || (p.puntos[g] = { xy: [], k: 0 });
    var b = p.caja, a1 = 0.7548776662466927, a2 = 0.5698402909980532;
    var o1 = ((g * 0.618034 + p.semilla) % 1), o2 = ((g * 0.41421356 + p.semilla * 1.7) % 1), intentos = 0;
    while (lista.xy.length < n * 2 && intentos < 60000) {
      lista.k++; intentos++;
      var x = b[0] + (b[2] - b[0]) * ((o1 + lista.k * a1) % 1);
      var y = b[1] + (b[3] - b[1]) * ((o2 + lista.k * a2) % 1);
      if (dentroDe(p.anillos, x, y)) lista.xy.push(x, y);
    }
    return lista.xy;
  }

  // ---------- Cámara ----------
  function angulos(C) {
    var a = C.yaw * Math.PI / 180, p = C.pitch * Math.PI / 180;
    C.cY = Math.cos(a); C.sY = Math.sin(a); C.cP = Math.cos(p); C.sP = Math.sin(p);
  }
  function proyR(C, x1, y1, Z, out) {
    var arriba = y1 * C.cP + Z * C.sP, prof = DIST + y1 * C.sP - Z * C.cP, k = C.escala * DIST / prof;
    out[0] = C.cx + k * x1; out[1] = C.cy - k * arriba;
    return out;
  }
  function proy3(C, X, Y, Z, out) { return proyR(C, X * C.cY - Y * C.sY, X * C.sY + Y * C.cY, Z, out); }
  var tmp = [0, 0];
  function encaje(yaw, pitch, h, isos, bajar, zoomMax) {
    var C = { yaw: yaw, pitch: pitch, escala: 1, cx: 0, cy: 0 };
    angulos(C);
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, o = [0, 0];
    (isos ? isos.map(function (i) { return porIso[i]; }) : paises).forEach(function (p) {
      if (!p) return;
      p.anillos.forEach(function (a) {
        for (var i = 0; i < a.length; i += 4) {
          proy3(C, a[i], a[i + 1], 0, o);
          if (o[0] < x0) x0 = o[0]; if (o[0] > x1) x1 = o[0]; if (o[1] < y0) y0 = o[1]; if (o[1] > y1) y1 = o[1];
        }
      });
    });
    var bw = Math.max(40, h.r - h.l), bh = Math.max(40, h.b - h.t);
    var e = Math.min(bw / Math.max(1e-6, x1 - x0), bh / Math.max(1e-6, y1 - y0));
    if (zoomMax) e = Math.min(e, zoomMax);
    C.escala = e;
    C.cx = (h.l + h.r) / 2 - e * (x0 + x1) / 2;
    C.cy = (h.t + h.b) / 2 - e * (y0 + y1) / 2;
    // Con altura de sobra, el continente sube: arriba solo queda un margen corto.
    if (bajar) C.cy -= Math.max(0, (bh - e * (y1 - y0)) * 0.5 - Math.min(16, bh * 0.03));
    return C;
  }
  function camFinal() { return S.movil ? CAM_FINAL_MOVIL : CAM_FINAL; }
  function camReposo() {
    var f = camFinal(), C = encaje(f.yaw, f.pitch, S.hueco, null, true);
    C.grueso = f.grueso;
    return C;
  }
  function camFoco(iso) {
    var f = { yaw: K.yaw, pitch: K.pitch }, h = S.hueco, m = Math.min(h.r - h.l, h.b - h.t) * 0.16;
    var hh = { l: h.l + m, r: h.r - m, t: h.t + m * 1.6, b: h.b - m * 0.6 };
    var C = encaje(f.yaw, f.pitch, hh, [iso], false, CAM_BASE.escala * 3.5);
    // El canto de la maqueta se ve igual de grueso de cerca que de lejos.
    C.grueso = CAM_BASE.grueso * CAM_BASE.escala / C.escala;
    return C;
  }
  function ponCam(C) {
    K.yaw = C.yaw; K.pitch = C.pitch; K.escala = C.escala; K.cx = C.cx; K.cy = C.cy;
    if (C.grueso != null) K.grueso = C.grueso;
    angulos(K); S.sucio = true;
  }
  function animaCam(hacia, dur) {
    if (quieta || S.intro) { ponCam(hacia); pide(); return; }
    S.camAnim = { desde: { yaw: K.yaw, pitch: K.pitch, escala: K.escala, cx: K.cx, cy: K.cy, grueso: K.grueso },
                  hacia: hacia, t0: performance.now(), dur: dur || 750 };
    pide();
  }

  // =====================================================================================================
  // Mapa base: retícula, tierra vecina rayada, la maqueta (cantos y sombra) y la cara de arriba de cada país.
  // =====================================================================================================
  function traza(c, a, Z) {
    var o = tmp;
    proy3(K, a[0], a[1], Z, o); c.moveTo(o[0], o[1]);
    for (var i = 2; i < a.length; i += 2) { proy3(K, a[i], a[i + 1], Z, o); c.lineTo(o[0], o[1]); }
    c.closePath();
  }
  function hazTrama() {
    var t = document.createElement("canvas"), s = 7 * S.dpr;
    t.width = s; t.height = s;
    var c = t.getContext("2d");
    c.strokeStyle = "rgba(60,42,27,.32)"; c.lineWidth = 0.9 * S.dpr;
    c.beginPath(); c.moveTo(-1, s + 1); c.lineTo(s + 1, -1); c.moveTo(-1, 1); c.lineTo(1, -1); c.moveTo(s - 1, s + 1); c.lineTo(s + 1, s - 1); c.stroke();
    trama = ctx.createPattern(t, "repeat");
    if (trama && trama.setTransform && window.DOMMatrix) trama.setTransform(new DOMMatrix().scale(1 / S.dpr));
  }
  // El mapa no invade la fila de temas, el panel ni la línea del tiempo (al acercarse a un país, se corta en el
  // borde de su hueco).
  function areaMapa() {
    var A = { l: 0, t: 0, r: S.W, b: S.H };
    var abajo = S.rectTemas ? S.rectTemas.t - 4 : S.rectTiempo ? S.rectTiempo.t : S.H;
    if (S.rectPanel && S.movil) A.b = Math.min(abajo, S.rectPanel.t - 6);
    else if (S.rectPanel) { A.r = S.rectPanel.l - 12; A.b = abajo; }
    return A;
  }
  function recorteMapa(c) {
    var A = areaMapa();
    c.beginPath(); c.rect(A.l, A.t, A.r - A.l, A.b - A.t); c.clip();
  }
  function pintaBase(alfa) {
    var W = S.W, H = S.H, d = S.dpr, G = K.grueso;
    bctx.setTransform(d, 0, 0, d, 0, 0);
    bctx.clearRect(0, 0, W, H);
    paises.forEach(function (p) {
      var ruta = new Path2D();
      p.anillos.forEach(function (a) { traza(ruta, a, 0); });
      p.ruta = ruta;
    });
    if (alfa <= 0) return;
    bctx.save();
    recorteMapa(bctx);
    pintaBaseDentro(alfa, G);
    bctx.restore();
  }
  function pintaBaseDentro(alfa, G) {
    bctx.globalAlpha = alfa;
    // Retícula de 10° en el suelo (solo en el hueco del mapa, no bajo el panel); el ecuador, algo más marcado.
    bctx.save();
    bctx.beginPath(); bctx.rect(0, 0, S.hueco.r + 12, S.hueco.b + 18); bctx.clip();
    reticula.forEach(function (r) {
      bctx.beginPath();
      var a = r.a;
      proy3(K, a[0], a[1], -G, tmp); bctx.moveTo(tmp[0], tmp[1]);
      for (var i = 2; i < a.length; i += 2) { proy3(K, a[i], a[i + 1], -G, tmp); bctx.lineTo(tmp[0], tmp[1]); }
      bctx.strokeStyle = r.ecuador ? "rgba(140,58,29,.28)" : "rgba(30,24,18,.09)";
      bctx.lineWidth = r.ecuador ? 1 : 0.8; bctx.stroke();
    });
    // Tierra vecina (fuera del atlas): rayada, sin rellenar.
    bctx.beginPath();
    contexto.forEach(function (a) { traza(bctx, a, -G); });
    bctx.fillStyle = "rgba(227,213,188,.55)"; bctx.fill();
    if (trama) { bctx.fillStyle = trama; bctx.fill(); }
    bctx.strokeStyle = "rgba(60,42,27,.25)"; bctx.lineWidth = 0.6; bctx.stroke();
    bctx.restore();
    // Maqueta: sombra y cantos por capas.
    if (G > 0.5) {
      bctx.save();
      bctx.beginPath();
      paises.forEach(function (p) { p.anillos.forEach(function (a) { traza(bctx, a, -G); }); });
      bctx.shadowColor = "rgba(60,38,18,.32)"; bctx.shadowBlur = 20; bctx.shadowOffsetY = 12; bctx.shadowOffsetX = 4;
      bctx.fillStyle = "#6e4d2c"; bctx.fill();
      bctx.restore();
      var N = 6;
      for (var k = 1; k <= N; k++) {
        var Z = -G + G * k / (N + 1);
        bctx.beginPath();
        paises.forEach(function (p) { p.anillos.forEach(function (a) { traza(bctx, a, Z); }); });
        bctx.fillStyle = mezcla("#6e4d2c", "#c49b62", k / N); bctx.fill();
      }
    }
    // Cara de arriba: papel algo más claro que la lámina.
    paises.forEach(function (p) { bctx.fillStyle = "#fbf7ef"; bctx.fill(p.ruta); });
    bctx.globalAlpha = 1;
  }

  // =====================================================================================================
  // Las cuatro infografías
  // =====================================================================================================
  function crecimiento(p, ahora) {
    if (quieta) return 1;
    var k = clamp01((ahora - S.inicio - p.orden * 40) / 900);
    return suave(k);
  }
  function quad(c, pts) {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
  }
  // ---- Tierra: bandas de usos dentro de cada país ----
  function pintaBandas(V, ahora) {
    var o = [0, 0], q = [];
    paises.forEach(function (p) {
      var partes = V.extra[p.iso]; if (!partes || !p.reparto) return;
      var tot = valorEn(V.serie[p.iso], V, S.t); if (tot == null || !(tot > 0)) return;
      var g = crecimiento(p, ahora); if (g <= 0) return;
      var b = p.caja, acum = 0;
      ctx.save();
      ctx.clip(p.ruta);
      ctx.globalAlpha = (S.foco && S.foco !== p.iso ? 0.35 : 1) * g;
      V.usos.forEach(function (u) {
        var v = valorEn(partes[u.code], V, S.t); if (v == null) return;
        var f0 = acum, f1 = acum + v / tot * g; acum = f1;
        if (f1 - f0 <= 0) return;
        var ya = yDeFraccion(p, f0), yb = yDeFraccion(p, f1);
        if (f0 <= 0) ya -= 2;
        q.length = 0;
        [[b[0] - 3, ya], [b[2] + 3, ya], [b[2] + 3, yb], [b[0] - 3, yb]].forEach(function (pt) { proy3(K, pt[0], pt[1], 0, o); q.push(o[0], o[1]); });
        quad(ctx, q); ctx.fillStyle = u.color; ctx.fill();
        ctx.strokeStyle = "rgba(251,247,239,.7)"; ctx.lineWidth = 0.7; ctx.stroke();
      });
      ctx.restore();
    });
  }
  // ---- Comercio: el país teñido según su balanza ----
  function tonoBalanza(V, iso, t) {
    var x = valorEn(V.serie[iso], V, t), m = valorEn(V.extra[iso].imports, V, t);
    if (x == null || m == null || x + m <= 0) return null;
    var r = (x - m) / (x + m);
    return r >= 0 ? mezcla("#fbf7ef", "#c98a24", 0.12 + 0.88 * r) : mezcla("#fbf7ef", "#3f6e78", 0.12 + 0.88 * -r);
  }
  function pintaBalanza(V, ahora) {
    paises.forEach(function (p) {
      if (!V.extra[p.iso]) return;
      var c = tonoBalanza(V, p.iso, S.t); if (!c) return;
      var g = crecimiento(p, ahora);
      ctx.globalAlpha = g * (S.foco && S.foco !== p.iso ? 0.35 : 1);
      ctx.fillStyle = c; ctx.fill(p.ruta);
    });
    ctx.globalAlpha = 1;
  }
  // ---- Sin dato: rayado (nunca un cero) ----
  function pintaSinDato(V) {
    if (!trama) return;
    ctx.fillStyle = trama;
    paises.forEach(function (p) {
      var v = V.serie[p.iso] ? valorIdx(V.serie[p.iso], V, Math.round(S.t)) : null;
      if (v == null) { ctx.fill(p.ruta); return; }
      // Comercio con la regla «0 o NA»: sin importaciones con fuente no hay balanza, y eso es «sin dato», no neutro
      if (V.nuevo && V.extra[p.iso] && valorIdx(V.extra[p.iso].imports, V, Math.round(S.t)) == null) ctx.fill(p.ruta);
    });
  }
  // ---- Cultivos: mosaico de teselas ----
  // Cada país se tesela con hexágonos que son partes iguales de sus toneladas del año; cada tesela toma el color de
  // un grupo de cultivos, en proporción a su peso (restos mayores), ordenadas en sectores alrededor del centro del
  // país, como una tarta con la forma del país. Dice qué se cultiva, no dónde ni cuánto (cuánto, en el ranking).
  var AREA_MAX = 0;
  function areaDe(p) { var s = 0; p.anillos.forEach(function (a) { s += Math.abs(areaAnillo(a)); }); return s; }
  function teselasDe(p) {
    var lado = Math.max(3.6, S.movil ? 3.4 : 4.2) / (CAM_BASE ? CAM_BASE.escala : 1);   // tesela mínima, ~4 px
    var clave = Math.round(lado * 1000);
    if (p.teselas && p.teselas.clave === clave) return p.teselas;
    // Más teselas en los países grandes (con la raíz del área), para que el tamaño de tesela no salte tanto entre
    // países: de unas 150 en el mayor a 30 en los pequeños (menos si ni así caben a ~4 px).
    if (!AREA_MAX) paises.forEach(function (q) { AREA_MAX = Math.max(AREA_MAX, areaDe(q)); });
    var area = areaDe(p), n = Math.max(30, Math.round(150 * Math.sqrt(area / AREA_MAX)));
    var paso = Math.max(lado, Math.sqrt(area / (n * 0.866)));
    var b = p.caja, cs = [], fila = 0, h = paso * 0.866;
    for (var y = b[1] + h / 2; y < b[3]; y += h, fila++) {
      for (var x = b[0] + (fila % 2 ? paso / 2 : 0); x < b[2] + paso / 2; x += paso) {
        if (dentroDe(p.anillos, x, y)) cs.push([x, y]);
      }
    }
    if (!cs.length) cs.push(p.punto.slice());
    // Orden por ángulo alrededor del punto interior, empezando en el norte y en el sentido de las agujas del reloj.
    var c0 = p.punto;
    cs.forEach(function (q) { var a = Math.atan2(q[0] - c0[0], q[1] - c0[1]); q[2] = a < 0 ? a + 2 * Math.PI : a; });
    cs.sort(function (u, v) { return u[2] - v[2]; });
    p.teselas = { clave: clave, cs: cs, r: paso / Math.sqrt(3) };   // radio del hexágono que llena el paso
    return p.teselas;
  }
  function reparto(partes, n) {
    // Restos mayores: n teselas repartidas en proporción a las partes.
    var tot = 0; partes.forEach(function (v) { tot += v; });
    if (!(tot > 0)) return partes.map(function () { return 0; });
    var exacto = partes.map(function (v) { return v / tot * n; }), ent = exacto.map(Math.floor), usadas = 0;
    ent.forEach(function (v) { usadas += v; });
    exacto.map(function (v, i) { return [v - ent[i], i]; }).sort(function (a, b) { return b[0] - a[0]; })
      .slice(0, n - usadas).forEach(function (r) { ent[r[1]]++; });
    return ent;
  }
  var HEX = [0, 1, 2, 3, 4, 5].map(function (k) { var a = Math.PI / 6 + k * Math.PI / 3; return [Math.cos(a), Math.sin(a)]; });
  function pintaMosaico(V, ahora) {
    var o = [0, 0];
    paises.forEach(function (p) {
      var gr = V.extra[p.iso]; if (!gr) return;
      var tot = valorEn(V.serie[p.iso], V, S.t); if (tot == null || !(tot > 0)) return;
      var g = crecimiento(p, ahora); if (g <= 0) return;
      var T = teselasDe(p), n = T.cs.length, cuantas = reparto(gr.map(function (a) { return Math.max(0, valorEn(a, V, S.t) || 0); }), n);
      var visibles = Math.round(n * g), k = 0, r = T.r * 0.86;
      ctx.globalAlpha = S.foco && S.foco !== p.iso ? 0.3 : 1;
      cuantas.forEach(function (m, gi) {
        ctx.beginPath();
        for (var j = 0; j < m && k < visibles; j++, k++) {
          var q = T.cs[k];
          for (var h = 0; h < 6; h++) {
            proy3(K, q[0] + HEX[h][0] * r, q[1] + HEX[h][1] * r, 0, o);
            if (h === 0) ctx.moveTo(o[0], o[1]); else ctx.lineTo(o[0], o[1]);
          }
          ctx.closePath();
        }
        ctx.fillStyle = V.grupos[gi].color; ctx.fill();
      });
      ctx.globalAlpha = 1;
    });
  }
  // ---- Ganado: puntos ----
  function unidadPuntos(V) {
    var objetivo = S.movil ? 1000 : 2100, bruto = V.maxReg / objetivo;
    var e = Math.pow(10, Math.floor(Math.log10(bruto))), pasos = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < pasos.length; i++) if (pasos[i] * e >= bruto) return pasos[i] * e;
    return 10 * e;
  }
  function asegUnidad(V) {
    if (!V.unidad || V.unidadMovil !== S.movil) { V.unidad = unidadPuntos(V); V.unidadMovil = S.movil; return true; }
    return false;
  }
  function unidadTxt(u) {
    if (u >= 1e6) { var m = u / 1e6; return m === 1 ? t("un millón de") : agrupa(m, 2) + " " + t("millones de"); }
    return agrupa(u, 0);
  }
  function pintaPuntos(V, ahora) {
    if (asegUnidad(V)) pintaCabecera();
    var u = V.unidad, r = S.movil ? 1.25 : 1.55, o = [0, 0];
    var porGrupo = V.grupos.map(function () { return []; });
    paises.forEach(function (p) {
      var gr = V.extra[p.iso]; if (!gr) return;
      var g = crecimiento(p, ahora); if (g <= 0) return;
      var apagado = S.foco && S.foco !== p.iso;
      gr.forEach(function (arr, k) {
        var v = valorEn(arr, V, S.t); if (v == null || v <= 0) return;
        var n = v / u * g, entero = Math.floor(n), resto = n - entero, xy = puntosDe(p, k, Math.ceil(n) + 1);
        var tope = Math.min(Math.ceil(n), xy.length / 2);
        for (var i = 0; i < tope; i++) {
          proy3(K, xy[2 * i], xy[2 * i + 1], 0, o);
          porGrupo[k].push(o[0], o[1], (i < entero ? 1 : resto) * (apagado ? 0.25 : 1));
        }
      });
    });
    porGrupo.forEach(function (lst, k) {
      ctx.fillStyle = V.grupos[k].color;
      // Los enteros, en un solo trazo; el último (a medias), con su opacidad.
      ctx.beginPath();
      var hay = false;
      for (var i = 0; i < lst.length; i += 3) {
        if (lst[i + 2] < 0.999) continue;
        ctx.moveTo(lst[i] + r, lst[i + 1]); ctx.arc(lst[i], lst[i + 1], r, 0, 6.2832); hay = true;
      }
      if (hay) ctx.fill();
      for (var j = 0; j < lst.length; j += 3) {
        if (lst[j + 2] >= 0.999) continue;
        ctx.globalAlpha = lst[j + 2]; ctx.beginPath(); ctx.arc(lst[j], lst[j + 1], r, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }
  // ---- Comercio: líneas desde cada país hasta su fila ----
  function pintaFlujos(V, ahora) {
    if (S.movil || S.foco || !S.rectFilas) return;
    var o = [0, 0], wmax = 13;
    var lista = [];
    paises.forEach(function (p) {
      var f = filas[p.iso]; if (!f || !f.visible) return;
      var v = valorEn(V.serie[p.iso], V, S.t); if (v == null || v <= 0) return;
      var g = crecimiento(p, ahora); if (g <= 0) return;
      proy3(K, p.punto[0], p.punto[1], 0, o);
      lista.push({ iso: p.iso, x0: o[0], y0: o[1], x1: S.rectFilas.l - 4, y1: S.rectFilas.t + f.pos + f.alto / 2, w: Math.max(0.8, wmax * v / V.vflujo), g: g });
    });
    lista.sort(function (a, b) { return b.w - a.w; });
    ctx.save();
    ctx.lineCap = "butt";
    lista.forEach(function (L) {
      var foco = S.hover === L.iso;
      var dx = L.x1 - L.x0, alto = Math.max(40, Math.min(160, Math.abs(dx) * 0.35));
      var c1x = L.x0 + dx * 0.15, c1y = L.y0 - alto, c2x = L.x1 - Math.max(40, dx * 0.35), c2y = L.y1;
      // Se dibuja hasta donde llega el crecimiento.
      ctx.beginPath(); ctx.moveTo(L.x0, L.y0);
      if (L.g >= 0.999) ctx.bezierCurveTo(c1x, c1y, c2x, c2y, L.x1, L.y1);
      else {
        var n = 24, k = Math.max(1, Math.round(n * L.g));
        for (var i = 1; i <= k; i++) {
          var t = i / n, u = 1 - t;
          ctx.lineTo(u * u * u * L.x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * L.x1,
                     u * u * u * L.y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * L.y1);
        }
      }
      ctx.strokeStyle = foco ? "rgba(140,58,29,.9)" : S.hover ? "rgba(192,85,46,.22)" : "rgba(192,85,46,.5)";
      ctx.lineWidth = L.w; ctx.stroke();
      ctx.fillStyle = foco ? "#8c3a1d" : "#c0552e";
      ctx.beginPath(); ctx.arc(L.x0, L.y0, 2.2, 0, 6.2832); ctx.fill();
    });
    ctx.restore();
  }
  function pintaBordes() {
    ctx.lineJoin = "round";
    paises.forEach(function (p) {
      var f = S.hover === p.iso || S.foco === p.iso;
      if (f) return;
      ctx.strokeStyle = "rgba(32,21,13,.55)"; ctx.lineWidth = 0.7; ctx.stroke(p.ruta);
    });
    [S.foco, S.hover].forEach(function (iso) {
      var p = iso && porIso[iso]; if (!p || !p.ruta) return;
      ctx.strokeStyle = "#8c3a1d"; ctx.lineWidth = 2; ctx.stroke(p.ruta);
    });
  }
  function velo() {
    if (!S.foco) return;
    ctx.fillStyle = "rgba(243,236,223,.5)";
    paises.forEach(function (p) { if (p.iso !== S.foco) ctx.fill(p.ruta); });
  }

  // =====================================================================================================
  // Entrada: el contorno se dibuja de sur a norte, luego se rellena y la lámina gira hasta la diagonal.
  // =====================================================================================================
  function pintaDibujo(ahora) {
    var k = clamp01((ahora - S.t0) / T_DIBUJO), front = Ymin + (Ymax - Ymin + 4) * enOut(k) - 2;
    proy3(K, 0, front, 0, tmp);
    var fy = tmp[1];
    proy3(K, 0, front + 50, 0, tmp);
    var norteArriba = tmp[1] < fy;           // boca abajo (al empezar), el norte queda abajo
    ctx.save();
    ctx.beginPath();
    if (norteArriba) ctx.rect(0, fy, S.W, S.H - fy); else ctx.rect(0, 0, S.W, fy);
    ctx.clip();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#20150d"; ctx.lineWidth = 1.15;
    paises.forEach(function (p) { ctx.stroke(p.ruta); });
    ctx.restore();
    if (k < 1) {
      // La tinta fresca, junto al frente.
      ctx.save();
      ctx.beginPath(); ctx.rect(0, norteArriba ? fy : fy - 18, S.W, 18); ctx.clip();
      ctx.strokeStyle = "#c0552e"; ctx.lineWidth = 2.2;
      paises.forEach(function (p) { ctx.stroke(p.ruta); });
      ctx.restore();
      var h = S.hueco;
      paraleloEl.style.transform = "translate(" + Math.round(h.l) + "px," + Math.round(fy) + "px)";
      paraleloEl.style.width = Math.round(h.r - h.l) + "px";
      var ll = proy.invert([0, -front]), lat = ll ? Math.round(ll[1]) : 0;
      paraleloTxt.textContent = Math.abs(lat) + "° " + (lat < 0 ? "S" : lat > 0 ? "N" : "");
    }
    return k;
  }
  function pasoIntro(ahora) {
    var e = ahora - S.t0, f = camFinal();
    if (!CAM_VUELTA) CAM_VUELTA = camVuelta();
    var ev = enOut(clamp01((e - T_VUELTA0) / T_VUELTA));
    var kg = clamp01((e - T_GIRO0) / T_GIRO), eg = enOut(kg), C;
    if (kg <= 0) {
      // Boca abajo mientras se dibuja; luego media vuelta en el plano, a escala fija (cabe en cualquier ángulo).
      C = { yaw: YAW_INICIO * (1 - ev), pitch: 0, escala: CAM_VUELTA.escala, cx: CAM_VUELTA.cx, cy: CAM_VUELTA.cy, grueso: 0 };
    } else {
      // De la vista plana a la diagonal, encajando el mapa en su hueco en cada paso.
      var yaw = f.yaw * eg, pitch = f.pitch * eg, F = encaje(yaw, pitch, S.hueco, null, true);
      C = { yaw: yaw, pitch: pitch, grueso: f.grueso * eg,
            escala: CAM_VUELTA.escala + (F.escala - CAM_VUELTA.escala) * eg,
            cx: CAM_VUELTA.cx + (F.cx - CAM_VUELTA.cx) * eg, cy: CAM_VUELTA.cy + (F.cy - CAM_VUELTA.cy) * eg };
    }
    ponCam(C);
    var alfa = clamp01((e - T_RELLENO0) / T_RELLENO);
    raiz.classList.toggle("dibujando", e < T_GIRO0);
    raiz.classList.toggle("trazando", e < T_DIBUJO);
    if (e >= T_GIRO0 + T_GIRO) terminaIntro();
    return alfa;
  }
  var CAM_VUELTA = null;
  function camVuelta() {
    var e = Infinity, h = S.hueco;
    for (var a = 0; a <= 180; a += 15) e = Math.min(e, encaje(a, 0, h, null, false).escala);
    // El origen del plano es el centro de la caja del continente (fitExtent lo centra).
    return { escala: e, cx: (h.l + h.r) / 2, cy: (h.t + h.b) / 2 };
  }
  function terminaIntro() {
    if (!S.intro) return;
    S.intro = false;
    raiz.classList.remove("dibujando"); raiz.classList.remove("trazando");
    CAM_BASE = camReposo();
    if (!S.camAnim) ponCam(S.foco ? camFoco(S.foco) : CAM_BASE);
    S.inicio = Math.min(S.inicio, performance.now());
    calculaAlturas();
    pide();
  }

  // =====================================================================================================
  // Rótulos de países (HTML encima del lienzo), sin pisarse entre ellos ni con el panel
  // =====================================================================================================
  function hazRotulos() {
    rotulos.textContent = ""; rotulo = {};
    (S.movil ? ROTULADOS_MOVIL : ROTULADOS).forEach(function (iso) {
      var p = porIso[iso]; if (!p) return;
      var e = el("span", "cap", p.nombre);
      rotulos.appendChild(e); rotulo[iso] = { el: e, w: 0, h: 0 };
    });
  }
  function colocaRotulos() {
    var o = [0, 0], puestos = [];
    // Solo dentro del área del mapa (la misma que recorta el lienzo): nunca sobre el panel ni la línea del tiempo.
    var A = areaMapa();
    A = { l: A.l + 2, t: A.t + 2, r: A.r - 2, b: A.b - 2 };
    var lista = Object.keys(rotulo).map(function (iso) {
      var p = porIso[iso], r = rotulo[iso];
      if (!r.w) { r.w = r.el.offsetWidth || 60; r.h = r.el.offsetHeight || 14; }
      proy3(K, p.punto[0], p.punto[1], 0, o);
      return { iso: iso, x: o[0], y: o[1], r: r };
    }).sort(function (a, b) { return b.r.w - a.r.w; });
    lista.forEach(function (L) {
      var w = L.r.w, h = L.r.h, ok = null;
      var pruebas = [[-w / 2, 7], [-w / 2, -h - 7], [8, -h / 2], [-w - 8, -h / 2]];
      for (var k = 0; k < pruebas.length && !ok; k++) {
        var x = L.x + pruebas[k][0], y = L.y + pruebas[k][1], bien = x > A.l && y > A.t && x + w < A.r && y + h < A.b;
        for (var j = 0; j < puestos.length && bien; j++) {
          var q = puestos[j];
          if (x < q.x + q.w + 4 && x + w + 4 > q.x && y < q.y + q.h + 2 && y + h + 2 > q.y) bien = false;
        }
        if (bien) ok = { x: x, y: y, w: w, h: h };
      }
      L.r.el.classList.toggle("tapa", !ok);
      L.r.pos = ok;
      if (ok) { puestos.push(ok); L.r.el.style.transform = "translate(" + Math.round(ok.x) + "px," + Math.round(ok.y) + "px)"; }
      L.r.el.classList.toggle("foco", S.hover === L.iso || S.foco === L.iso);
    });
  }

  // =====================================================================================================
  // Índice de temas (navegación)
  // =====================================================================================================
  function enlaceVisor(tema, iso) {
    var p = ["cat=" + tema.cat];
    if (tema.indOk) p.push("ind=" + tema.ind);
    p.push("year=" + Math.round(S.t));
    if (iso) p.push("t=" + iso);
    return I18N.conLang("visor.html#" + p.join("&"));
  }
  function pintaIndice() {
    // Una fila de temas bajo el mapa: se cambia al pinchar y, con ratón, al pasar por encima (con un pequeño
    // retardo, para que no salte al cruzar la fila camino de otra cosa).
    indiceEl.textContent = "";
    S.orden.forEach(function (id) {
      var V = S.vars[id], T = V.tema;
      var li = el("li"); li.dataset.tema = id;
      var b = el("button", "tema"); b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.appendChild(el("span", "num", T.num));
      b.appendChild(el("span", "nombre", T.titulo));
      b.appendChild(el("span", "anios", V.y0 + "–" + V.y1));
      var espera = null;
      b.addEventListener("click", function () { clearTimeout(espera); elige(id); });
      b.addEventListener("pointerenter", function (e) {
        if (e.pointerType !== "mouse") return;
        clearTimeout(espera); espera = setTimeout(function () { elige(id); }, 220);
      });
      b.addEventListener("pointerleave", function () { clearTimeout(espera); });
      li.appendChild(b);
      indiceEl.appendChild(li);
    });
    marcaIndice();
  }
  function marcaIndice() {
    Array.prototype.forEach.call(indiceEl.children, function (li) {
      var on = li.dataset.tema === S.activa;
      li.classList.toggle("activo", on);
      li.querySelector(".tema").setAttribute("aria-pressed", on ? "true" : "false");
    });
    actualizaEnlaces();
  }
  var enlacesClave = "";
  function actualizaEnlaces() {
    var V = S.vars[S.activa]; if (!V) return;
    var clave = S.activa + Math.round(S.t) + (S.foco || "");
    if (clave === enlacesClave) return;
    enlacesClave = clave;
    // El botón grande entra al visor con el tema, el año y (si lo hay) el país que se ven en la portada.
    entrarEl.href = enlaceVisor(V.tema, S.foco);
    $("entrarQue").textContent = V.tema.titulo + (S.foco ? " · " + porIso[S.foco].nombre : "") + " · " + Math.round(S.t);
    var ad = detalleEl.querySelector("a.visor");
    if (ad) ad.href = enlaceVisor(V.tema, S.foco);
  }

  // =====================================================================================================
  // Panel: cabecera del tema, cifras de la región, ranking vivo y detalle del país
  // =====================================================================================================
  function chip(color, txt, clase) {
    var s = el("span"), i = el("i", clase || null);
    if (color) i.style.background = color;
    s.appendChild(i); s.appendChild(document.createTextNode(txt));
    return s;
  }
  function pintaCabecera() {
    var V = S.vars[S.activa]; if (!V) return;
    var T = V.tema, txt = (S.movil && T.figuraMovil) || T.figura;
    if (T.forma === "puntos") { asegUnidad(V); txt = txt.replace("{u}", unidadTxt(V.unidad)); }
    figuraEl.textContent = txt;
    leyendaEl.textContent = "";
    if (T.forma === "puntos") V.grupos.forEach(function (g) { leyendaEl.appendChild(chip(g.color, g.nombre)); });
    if (T.forma === "mosaico") V.grupos.forEach(function (g) { leyendaEl.appendChild(chip(g.color, g.nombre, "hex")); });
    if (T.forma === "bandas") V.usos.forEach(function (u) { leyendaEl.appendChild(chip(u.color, u.nombre, "sq")); });
    if (T.forma === "flujos") {
      leyendaEl.appendChild(chip("#c98a24", t("Exporta más"), "sq"));
      leyendaEl.appendChild(chip("#3f6e78", t("Importa más"), "sq"));
    }
    leyendaEl.appendChild(chip(null, t("Sin dato"), "raya-sin"));
    rankingTit.textContent = T.rankTit;
  }
  var claveHecha = "";
  function pintaClave() {
    var V = S.vars[S.activa]; if (!V) return;
    var anio = Math.round(S.t), k = S.activa + anio;
    if (k === claveHecha) return;
    claveHecha = k;
    claveEl.textContent = "";
    var T = V.tema, s = suma(V, anio), N = V.isos.length;
    pintaCurvaPie(V, anio);
    var quien = s.n === N ? t("los {n} países", { n: N }) : t("{s} de los {n} países", { s: s.n, n: N });
    if (!s.n) { claveEl.appendChild(el("span", "grande", t("Sin datos este año"))); return; }
    if (T.forma === "mosaico" || T.forma === "puntos") {
      claveEl.appendChild(el("span", "grande", cifra(s.s, T.unidad)));
      claveEl.appendChild(document.createTextNode(t("Suma de {q}", { q: quien })));
      if (T.forma === "puntos" || T.forma === "mosaico") {
        var tot = 0, por = V.grupos.map(function (g, gi) {
          var x = 0; V.isos.forEach(function (iso) { if (valorIdx(V.serie[iso], V, anio) != null) x += valorIdx(V.extra[iso][gi], V, anio) || 0; });
          tot += x; return x;
        });
        claveEl.appendChild(barraComp(por.map(function (x, gi) { return { f: tot ? x / tot : 0, c: V.grupos[gi].color, t: V.grupos[gi].nombre + ": " + pct(tot ? x / tot : 0) }; })));
      }
    } else if (T.forma === "bandas") {
      var sumas = {}, total = 0;
      V.usos.forEach(function (u) { sumas[u.code] = 0; });
      V.isos.forEach(function (iso) {
        if (valorIdx(V.serie[iso], V, anio) == null) return;
        V.usos.forEach(function (u) { var v = valorIdx(V.extra[iso][u.code], V, anio); sumas[u.code] += v; total += v; });
      });
      var u0 = V.usos[0], u1 = V.usos[1];
      claveEl.appendChild(el("span", "grande", pct(sumas[u0.code] / total) + " " + u0.nombre.toLowerCase()));
      claveEl.appendChild(document.createTextNode((u1 ? t("y {p} {n}, ", { p: pct(sumas[u1.code] / total), n: u1.nombre.toLowerCase() }) : "") + t("en la superficie de {q}", { q: quien })));
      claveEl.appendChild(barraComp(V.usos.map(function (u) { return { f: sumas[u.code] / total, c: u.color, t: u.nombre + ": " + pct(sumas[u.code] / total) }; })));
    } else if (T.forma === "flujos") {
      var im = 0, nm = 0;
      V.isos.forEach(function (iso) { var v = valorIdx(V.extra[iso].imports, V, anio); if (v != null) { im += v; nm++; } });
      claveEl.appendChild(el("span", "grande", cifra(s.s, "t")));
      var impTxt = nm ? (V.nuevo && nm < N ? t("; importadas: {x} ({m} de los {n})", { x: cifra(im, "t"), m: nm, n: N }) : t("; importadas: {x}", { x: cifra(im, "t") })) : "";
      claveEl.appendChild(document.createTextNode(t("exportadas por {q}", { q: quien }) + impTxt));
    }
  }
  function barraComp(partes) {
    var c = el("div", "comp");
    partes.forEach(function (p) {
      var i = el("i"); i.style.width = (p.f * 100) + "%"; i.style.background = p.c; i.title = p.t; c.appendChild(i);
    });
    return c;
  }
  // ---- Ranking ----
  function nombreDe(iso, V) { return porIso[iso] ? porIso[iso].nombre : (V && V.nombres[iso]) || iso; }
  function hazFilas() {
    var V = S.vars[S.activa]; if (!V) return;
    filasEl.textContent = ""; filas = {};
    V.isos.slice().sort(function (a, b) { return nombreDe(a, V).localeCompare(nombreDe(b, V), LOCALE); })
      .forEach(function (iso) {
        var f = el("div", "fila"); f.dataset.iso = iso;
        var nombre = nombreDe(iso, V);
        f.appendChild(el("span", "n", nombre));
        var b = el("span", "b"), segs = [];
        var nseg = V.tema.forma === "puntos" || V.tema.forma === "mosaico" ? V.grupos.length : V.tema.forma === "bandas" ? V.usos.length : V.tema.forma === "flujos" ? 2 : 1;
        for (var k = 0; k < nseg; k++) {
          var i = el("i");
          if (V.tema.forma === "puntos" || V.tema.forma === "mosaico") i.style.background = V.grupos[k].color;
          else if (V.tema.forma === "bandas") i.style.background = V.usos[k].color;
          else if (V.tema.forma === "flujos") i.style.background = k === 0 ? "#4f7f8c" : "#c0552e";
          else i.style.background = "#d39a2c";
          b.appendChild(i); segs.push(i);
        }
        if (V.tema.forma === "flujos") { var eje = el("i", "eje"); b.appendChild(eje); }
        f.appendChild(b);
        var v = el("span", "v"); f.appendChild(v);
        f.addEventListener("mouseenter", function () { señala(iso); });
        f.addEventListener("mouseleave", function () { señala(null); });
        f.addEventListener("click", function () { enfoca(iso); });
        filasEl.appendChild(f);
        filas[iso] = { el: f, segs: segs, v: v, pos: null, objetivo: 0, alto: 20, visible: true, txt: "", est: "" };
      });
    mideFilas();
  }
  function mideFilas() {
    var V = S.vars[S.activa]; if (!V) return;
    var r = filasEl.getBoundingClientRect(), lr = lamina.getBoundingClientRect();
    S.rectFilas = { l: r.left - lr.left, t: r.top - lr.top, w: r.width, h: r.height };
    var n = V.isos.length, alto = Math.min(24, Math.max(15, r.height / n));
    S.filasVisibles = Math.max(1, Math.min(n, Math.floor(r.height / alto)));
    S.altoFila = alto;
  }
  var rankingHecho = "";
  function ordenFilas(V, anio) {
    var T = V.tema;
    function clave(iso) {
      var v = valorIdx(V.serie[iso], V, anio);
      if (v == null) return null;
      if (T.forma === "bandas") return valorIdx(V.extra[iso][V.usos[0].code], V, anio) / v;
      return v;
    }
    return V.isos.map(function (iso) { return { iso: iso, k: clave(iso) }; }).sort(function (a, b) {
      if (a.k == null && b.k == null) return nombreDe(a.iso, V).localeCompare(nombreDe(b.iso, V), LOCALE);
      if (a.k == null) return 1; if (b.k == null) return -1;
      return b.k - a.k;
    });
  }
  function actualizaFilas(dt) {
    var V = S.vars[S.activa]; if (!V || !S.rectFilas) return;
    var T = V.tema, anio = Math.round(S.t), clave = S.activa + anio;
    if (clave !== rankingHecho) {
      rankingHecho = clave;
      // Barras a la escala del mayor del año (el ranking compara países dentro de un año; el mapa, entre años).
      var mx = 0;
      V.isos.forEach(function (iso) {
        var v = valorIdx(V.serie[iso], V, anio);
        if (T.forma === "flujos") v = Math.max(v || 0, valorIdx(V.extra[iso].imports, V, anio) || 0);
        if (v != null && v > mx) mx = v;
      });
      S.escalaFila = mx > 0 ? mx : 1;
      ordenFilas(V, anio).forEach(function (o, i) {
        var f = filas[o.iso]; if (!f) return;
        f.objetivo = i * S.altoFila; f.alto = S.altoFila;
        f.visible = i < S.filasVisibles;
        f.sin = o.k == null;
        var txt;
        if (o.k == null) txt = t("sin dato");
        else if (T.forma === "bandas") txt = pct(o.k);
        else txt = compacto(o.k);
        if (txt !== f.txt) { f.txt = txt; f.v.textContent = txt; }
        f.el.classList.toggle("sin", f.sin);
        f.el.style.opacity = f.visible ? "" : "0";
        f.el.style.pointerEvents = f.visible ? "" : "none";
        f.el.style.height = S.altoFila + "px";
      });
    }
    var E = S.escalaFila || 1;
    Object.keys(filas).forEach(function (iso) {
      var f = filas[iso];
      // Cada fila salta a su puesto (sin deslizarse: así nunca se pisan dos nombres).
      f.pos = f.objetivo;
      var tr = "translateY(" + f.pos.toFixed(1) + "px)";
      if (tr !== f.tr) { f.tr = tr; f.el.style.transform = tr; }
      f.el.classList.toggle("foco", S.hover === iso || S.foco === iso);
      // Barras con el valor del año fraccionario (se mueven sin saltos al reproducir).
      var tot = valorEn(V.serie[iso], V, S.t), w = [];
      if (tot == null) { f.segs.forEach(function (s) { s.style.width = "0"; }); return; }
      if (T.forma === "puntos" || T.forma === "mosaico") w = V.extra[iso].map(function (a) { return (valorEn(a, V, S.t) || 0) / E; });
      else if (T.forma === "bandas") w = V.usos.map(function (u) { return (valorEn(V.extra[iso][u.code], V, S.t) || 0) / tot; });
      else if (T.forma === "flujos") w = [Math.min(1, (valorEn(V.extra[iso].imports, V, S.t) || 0) / E) / 2, Math.min(1, tot / E) / 2];
      var x = 0;
      f.segs.forEach(function (s, i) {
        var ww = Math.max(0, Math.min(100 - x, (w[i] || 0) * 100));
        if (T.forma === "flujos") {
          s.style.left = i === 0 ? (50 - ww) + "%" : "50%";
          s.style.width = ww + "%";
        } else { s.style.left = x + "%"; s.style.width = ww + "%"; x += ww; }
      });
    });
  }
  // ---- Detalle del país enfocado ----
  var detalleHecho = "";
  function pintaDetalle(forzar) {
    var V = S.vars[S.activa];
    if (!S.foco || !V) { detalleEl.hidden = true; rankingEl.hidden = false; claveEl.hidden = false; return; }
    detalleEl.hidden = false; rankingEl.hidden = true; claveEl.hidden = true;
    var anio = Math.round(S.t), clave = S.activa + anio + S.foco;
    if (clave === detalleHecho && !forzar) return;
    detalleHecho = clave;
    var iso = S.foco, p = porIso[iso], T = V.tema;
    detalleEl.textContent = "";
    detalleEl.appendChild(el("h2", null, p.nombre));
    var v = V.serie[iso] ? valorIdx(V.serie[iso], V, anio) : null;
    var dato = el("p", "dato");
    if (v == null) { dato.textContent = t("Sin dato en {a}", { a: anio }); dato.classList.add("sin"); }
    else if (T.forma === "bandas") dato.textContent = cifra(v, "km²");
    else dato.textContent = cifra(v, T.unidad);
    detalleEl.appendChild(dato);
    detalleEl.appendChild(el("p", "que", T.que + ", " + anio));
    if (v != null) {
      var ul = el("ul", "partes");
      partesDe(V, iso, anio).forEach(function (q) {
        var li = el("li"), i = el("i"); i.style.background = q.c; li.appendChild(i);
        li.appendChild(el("span", null, q.n)); li.appendChild(el("span", null, q.v)); ul.appendChild(li);
      });
      if (ul.children.length) detalleEl.appendChild(ul);
    }
    detalleEl.appendChild(miniCurva(V, iso));
    var e = estimacion(V, iso, anio, v);
    if (e) detalleEl.appendChild(el("p", "est", e));
    var acc = el("p", "acciones");
    var a = el("a", "visor", t("Abrir {p} en el visor →", { p: p.nombre })); a.href = enlaceVisor(T, iso);
    var b = el("button", null, t("Volver a toda la región")); b.type = "button";
    b.addEventListener("click", function () { enfoca(null); });
    acc.appendChild(a); acc.appendChild(b);
    detalleEl.appendChild(acc);
  }
  function partesDe(V, iso, anio) {
    var T = V.tema, out = [], v = valorIdx(V.serie[iso], V, anio);
    if (T.forma === "puntos" || T.forma === "mosaico") {
      V.grupos.forEach(function (g, gi) {
        var x = valorIdx(V.extra[iso][gi], V, anio);
        if (x != null && x > 0) out.push({ c: g.color, n: g.nombre, v: compacto(x) });
      });
    } else if (T.forma === "bandas") {
      V.usos.forEach(function (u) {
        var x = valorIdx(V.extra[iso][u.code], V, anio);
        if (x != null) out.push({ c: u.color, n: u.nombre, v: pct(x / v) });
      });
    } else if (T.forma === "flujos") {
      var m = valorIdx(V.extra[iso].imports, V, anio);
      out.push({ c: "#c0552e", n: t("Exportaciones"), v: compacto(v) + " t" });
      if (m == null && V.nuevo) out.push({ c: "#b8a98f", n: t("Balanza"), v: t("sin dato") });
      if (m != null) {
        out.push({ c: "#4f7f8c", n: t("Importaciones"), v: compacto(m) + " t" });
        out.push({ c: v >= m ? "#c98a24" : "#3f6e78", n: t("Balanza"), v: (v >= m ? "+" : "−") + compacto(Math.abs(v - m)) + " t" });
      }
    }
    return out;
  }
  function estimacion(V, iso, anio, v, corto) {
    var es = V.est[iso], pe = v != null && es ? valorIdx(es, V, anio) : null;
    if (typeof pe !== "number") return null;
    var d = corto ? "" : t(" (detalle en el visor)");
    return pe >= 99.5 ? t("Cifra estimada{d}.", { d: d }) : pe > 0.5 ? t("Estimada en un {p} %{d}.", { p: Math.round(pe), d: d }) : t("Cifra de fuente.");
  }
  function miniCurva(V, iso) {
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    var W = 300, H = 80, T = V.tema;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("Serie de {p}, {a}; pulsa para ir a un año", { p: porIso[iso].nombre, a: V.y0 + "–" + V.y1 }));
    var serie = [];
    for (var i = V.i0; i <= V.i1; i++) {
      var v = V.serie[iso][i];
      if (T.forma === "bandas" && v != null) v = V.extra[iso][V.usos[0].code][i] / v;
      serie.push(v);
    }
    var mx = 0; serie.forEach(function (v) { if (v != null && v > mx) mx = v; });
    if (!(mx > 0)) mx = 1;
    var x = function (i) { return i / (serie.length - 1) * W; }, y = function (v) { return H - 4 - v / mx * (H - 10); };
    var d = "", a = "", tramo = [];
    function cierra() {
      if (tramo.length > 1) {
        d += "M" + tramo.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join("L");
        a += "M" + tramo[0][0].toFixed(1) + "," + H + "L" + tramo.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join("L") + "L" + tramo[tramo.length - 1][0].toFixed(1) + "," + H + "Z";
      }
      tramo = [];
    }
    serie.forEach(function (v, i) { if (v == null) cierra(); else tramo.push([x(i), y(v)]); });
    cierra();
    var area = document.createElementNS(NS, "path"); area.setAttribute("d", a); area.setAttribute("fill", "rgba(211,154,44,.25)");
    var lin = document.createElementNS(NS, "path"); lin.setAttribute("d", d); lin.setAttribute("fill", "none");
    lin.setAttribute("stroke", "#8c3a1d"); lin.setAttribute("stroke-width", "1.4"); lin.setAttribute("vector-effect", "non-scaling-stroke");
    var base = document.createElementNS(NS, "line");
    base.setAttribute("x1", 0); base.setAttribute("x2", W); base.setAttribute("y1", H); base.setAttribute("y2", H);
    base.setAttribute("stroke", "#1e1812"); base.setAttribute("stroke-width", "1"); base.setAttribute("vector-effect", "non-scaling-stroke");
    var ia = Math.round(S.t) - V.y0, xm = x(ia);
    var marca = document.createElementNS(NS, "line");
    marca.setAttribute("x1", xm); marca.setAttribute("x2", xm); marca.setAttribute("y1", 0); marca.setAttribute("y2", H);
    marca.setAttribute("stroke", "#c0552e"); marca.setAttribute("stroke-width", "2"); marca.setAttribute("vector-effect", "non-scaling-stroke");
    svg.appendChild(area); svg.appendChild(lin); svg.appendChild(base); svg.appendChild(marca);
    svg.addEventListener("click", function (ev) {
      var r = svg.getBoundingClientRect(), f = clamp01((ev.clientX - r.left) / r.width);
      irA(Math.round(V.y0 + f * (V.y1 - V.y0)));
    });
    return svg;
  }

  // =====================================================================================================
  // Tarjeta al pasar por un país
  // =====================================================================================================
  function enseñaFicha(iso, x, y) {
    var V = S.vars[S.activa], p = porIso[iso];
    if (!V || !p || S.movil) { escondeFicha(); return; }
    var anio = Math.round(S.t), T = V.tema, v = V.serie[iso] ? valorIdx(V.serie[iso], V, anio) : null;
    ficha.textContent = "";
    ficha.appendChild(el("b", null, p.nombre));
    ficha.appendChild(el("span", null, anio + " · " + T.titulo));
    var st = el("strong");
    if (v == null) { st.textContent = t("Sin dato"); st.className = "sin"; }
    else st.textContent = T.forma === "bandas" ? cifra(v, "km²") : cifra(v, T.unidad);
    ficha.appendChild(st);
    if (v != null) {
      var partes = partesDe(V, iso, anio);
      if (partes.length) {
        var ul = el("ul");
        partes.forEach(function (q) {
          var li = el("li"), i = el("i"); i.style.background = q.c; li.appendChild(i);
          li.appendChild(el("span", null, q.n)); li.appendChild(el("span", null, q.v)); ul.appendChild(li);
        });
        ficha.appendChild(ul);
      }
    }
    var e = estimacion(V, iso, anio, v, true);
    ficha.appendChild(el("em", null, (e ? e + " " : "") + t("Pulsa para acercarte.")));
    ficha.hidden = false;
    var fw = ficha.offsetWidth, fh = ficha.offsetHeight;
    var fx = x + 18, fy = y + 16;
    var limite = S.rectPanel ? S.rectPanel.l - 8 : S.W - 8;
    if (fx + fw > limite) fx = x - fw - 18;
    if (fy + fh > S.H - 8) fy = y - fh - 16;
    fx = Math.round(Math.max(8, fx)); fy = Math.round(Math.max(8, fy));
    ficha.style.transform = "translate(" + fx + "px," + fy + "px)";
    ficha._iso = iso; ficha._x = x; ficha._y = y;
    // Los rótulos que quedan debajo de la tarjeta se apagan (ningún texto asoma bajo otro).
    Object.keys(rotulo).forEach(function (k) {
      var q = rotulo[k].pos, bajo = !!q && q.x < fx + fw + 4 && q.x + q.w > fx - 4 && q.y < fy + fh + 4 && q.y + q.h > fy - 4;
      rotulo[k].el.classList.toggle("bajo", bajo);
    });
  }
  function escondeFicha() {
    ficha.hidden = true;
    Object.keys(rotulo).forEach(function (k) { rotulo[k].el.classList.remove("bajo"); });
  }
  function refrescaFicha() { if (!ficha.hidden && ficha._iso) enseñaFicha(ficha._iso, ficha._x, ficha._y); }
  function queHay(x, y) {
    var V = S.vars[S.activa];
    ctx.save(); ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    var r = null;
    for (var j = 0; j < paises.length; j++) {
      if (paises[j].ruta && ctx.isPointInPath(paises[j].ruta, x * S.dpr, y * S.dpr)) { r = paises[j].iso; break; }
    }
    ctx.restore();
    return r;
  }
  function señala(iso) {
    if (iso === S.hover) return;
    S.hover = iso; pide();
    Object.keys(rotulo).forEach(function (k) { rotulo[k].el.classList.toggle("foco", S.hover === k || S.foco === k); });
  }
  function enfoca(iso) {
    if (S.intro) terminaIntro();
    if (iso && !porIso[iso]) iso = null;
    if (iso === S.foco) return;
    S.foco = iso;
    escondeFicha();
    if (CAM_BASE) animaCam(iso ? camFoco(iso) : CAM_BASE, 800);
    pintaDetalle(true);
    actualizaEnlaces();
    pide();
  }

  // =====================================================================================================
  // Cambio de tema, línea del tiempo, reproducción
  // =====================================================================================================
  function elige(id, auto) {
    S.finCiclo = 0;
    if (S.intro) terminaIntro();
    if (!S.vars[id]) return;
    if (id === S.activa) return;
    S.activa = id;
    var V = S.vars[id];
    S.t = auto ? V.y0 : Math.min(Math.max(S.t, V.y0), V.y1);
    if (!S.tocando) S.t = Math.round(S.t);
    paises.forEach(function (p) { p.h = 0; });
    S.inicio = performance.now();
    claveHecha = ""; rankingHecho = ""; detalleHecho = "";
    marcaIndice(); pintaCabecera(); hazFilas(); hazMarcas(); pintaCurva(); calculaAlturas();
    actualizaTiempo(); pintaDetalle(true);
    pide();
  }
  function hazMarcas() {
    var V = S.vars[S.activa]; if (!V) return;
    marcasEl.textContent = "";
    var y0 = V.y0, y1 = V.y1, span = y1 - y0, ancho = Math.max(120, pista.clientWidth || 600);
    // Años rotulados: cada 20 o 40 (u 80), los que quepan sin pisarse (unos 46 px entre rótulos).
    var paso = [20, 40, 80].filter(function (p) { return p / span * ancho >= 46; })[0] || 80;
    var hueco = 46 / ancho;
    pista.setAttribute("aria-valuemin", y0); pista.setAttribute("aria-valuemax", y1);
    var etiquetas = [[y0, 0], [y1, 100]];
    for (var y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
      var x = (y - y0) / span * 100, i = el("i"); i.style.left = x + "%"; marcasEl.appendChild(i);
      if (y % paso === 0 && (y1 - y) / span > hueco * 1.1 && (y - y0) / span > hueco) etiquetas.push([y, x]);
    }
    etiquetas.forEach(function (e) {
      var b = el("b", null, e[0]); b.style.left = e[1] + "%";
      if (e[1] === 0) b.style.transform = "none";
      if (e[1] === 100) b.style.transform = "translateX(-100%)";
      marcasEl.appendChild(b);
    });
  }
  // La curva de la pista: el total regional, solo en los años con dato de todos los países (sin rellenar huecos).
  function pintaCurva() {
    var V = S.vars[S.activa]; if (!V) return;
    var T = V.tema, N = V.isos.length, W = 1000, H = 100, vals = [];
    for (var i = V.i0; i <= V.i1; i++) {
      var s = 0, n = 0, c0 = 0;
      V.isos.forEach(function (iso) {
        var v = V.serie[iso][i];
        if (v != null) { s += v; n++; if (T.forma === "bandas") c0 += V.extra[iso][V.usos[0].code][i]; }
      });
      vals.push(n === N || (V.nuevo && T.forma === "flujos" && n > 0) ? (T.forma === "bandas" ? c0 / s : s) : null);
    }
    var mx = 0; vals.forEach(function (v) { if (v != null && v > mx) mx = v; });
    curvaEl.setAttribute("viewBox", "0 0 " + W + " " + H);
    curvaEl.textContent = "";
    if (!(mx > 0)) { curvaPie.textContent = ""; return; }
    var NS = "http://www.w3.org/2000/svg", d = "", a = "", tramo = [];
    function cierra() {
      if (tramo.length > 1) {
        var p = tramo.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join("L");
        d += "M" + p; a += "M" + tramo[0][0].toFixed(1) + "," + H + "L" + p + "L" + tramo[tramo.length - 1][0].toFixed(1) + "," + H + "Z";
      }
      tramo = [];
    }
    vals.forEach(function (v, i) { if (v == null) cierra(); else tramo.push([i / (vals.length - 1) * W, H - v / mx * (H - 6)]); });
    cierra();
    var ar = document.createElementNS(NS, "path"); ar.setAttribute("class", "area"); ar.setAttribute("d", a);
    var li = document.createElementNS(NS, "path"); li.setAttribute("class", "linea"); li.setAttribute("d", d);
    curvaEl.appendChild(ar); curvaEl.appendChild(li);
    var hayHueco = vals.some(function (v) { return v == null; });
    curvaPie.textContent = t("Curva: ") + T.curva.replace("{n}", N) + (hayHueco ? t(" (solo los años con dato de todos)") : "");
  }
  // Pie de la curva del comercio con la regla «0 o NA»: dice cuantos paises entran ese año (exports_n de America Latina)
  function pintaCurvaPie(V, anio) {
    if (!V || !V.nuevo || !V.nExp || V.tema.forma !== "flujos" || !curvaPie.textContent) return;
    var i = anio - V.years[0], n = i >= 0 && i < V.nExp.length ? V.nExp[i] : null;
    if (n == null) return;
    var T = V.tema;
    curvaPie.textContent = t("Curva: ") + (n < V.nTot ? T.curvaCon.replace("{n}", n) : T.curva.replace("{n}", V.nTot));
  }
  var anioPintado = null;
  function actualizaTiempo() {
    var V = S.vars[S.activa]; if (!V) return;
    var f = (S.t - V.y0) / (V.y1 - V.y0);
    mango.style.left = (f * 100) + "%";
    // El rótulo del año no se sale de la pista por los extremos.
    mangoTxt.style.transform = "translateX(" + (-100 * Math.min(1, Math.max(0, (f - 0.03) / 0.94))).toFixed(1) + "%)";
    var anio = Math.round(S.t);
    var clave = S.activa + anio;
    if (clave !== anioPintado) {
      anioPintado = clave;
      anioEl.textContent = anio; mangoTxt.textContent = anio;
      pista.setAttribute("aria-valuenow", anio);
      pintaClave(); pintaDetalle(); refrescaFicha(); actualizaEnlaces();
    }
  }
  function ponPlay(on) {
    S.tocando = on;
    playBtn.setAttribute("aria-label", on ? t("Pausar") : t("Reproducir"));
    playIco.setAttribute("d", on ? "M5 3h3.5v14H5zM11.5 3H15v14h-3.5z" : "M6 3.5l10 6.5-10 6.5z");
    if (!on) S.t = Math.round(S.t);
    actualizaTiempo(); pide();
  }
  playBtn.addEventListener("click", function () {
    var V = S.vars[S.activa]; if (!V) return;
    if (S.intro) terminaIntro();
    if (!S.tocando && S.t >= V.y1) S.t = V.y0;
    // Solo esta pausa explícita para el ciclo entre temas; al volver a reproducir, sigue rotando.
    S.finCiclo = 0;
    ponPlay(!S.tocando);
  });
  // Mover el año (pista, teclado, curva del país) no para la reproducción ni el ciclo entre temas.
  function irA(anio) {
    var V = S.vars[S.activa]; if (!V) return;
    S.finCiclo = 0;
    S.t = Math.min(V.y1, Math.max(V.y0, anio));
    actualizaTiempo(); pide();
  }
  (function arrastraPista() {
    var activo = false, seguia = false;
    function aAnio(e) {
      var V = S.vars[S.activa]; if (!V) return;
      var r = pista.getBoundingClientRect(), f = clamp01((e.clientX - r.left) / r.width);
      irA(Math.round(V.y0 + f * (V.y1 - V.y0)));
    }
    pista.addEventListener("pointerdown", function (e) {
      if (S.intro) terminaIntro();
      // Mientras se arrastra, el tiempo se queda quieto; al soltar, si sonaba, sigue sonando.
      activo = true; seguia = S.tocando; pista.setPointerCapture(e.pointerId); if (S.tocando) ponPlay(false); aAnio(e);
    });
    pista.addEventListener("pointermove", function (e) { if (activo) aAnio(e); });
    function suelta() { if (activo && seguia) ponPlay(true); activo = false; seguia = false; }
    pista.addEventListener("pointerup", suelta);
    pista.addEventListener("pointercancel", suelta);
  })();
  document.addEventListener("keydown", function (e) {
    var V = S.vars[S.activa]; if (!V) return;
    var t = e.target, enControl = t && t.closest && t.closest("a, button");
    if (e.key === "Escape" && S.foco) { enfoca(null); return; }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (t && t.closest && t.closest("#indice")) return;
      e.preventDefault();
      irA(Math.round(S.t) + (e.key === "ArrowLeft" ? -1 : 1));
    } else if ((e.key === " " || e.code === "Space") && !enControl) {
      e.preventDefault();
      if (!S.tocando && S.t >= V.y1) S.t = V.y0;
      ponPlay(!S.tocando);
    } else if (t === pista && (e.key === "Home" || e.key === "End")) {
      e.preventDefault(); irA(e.key === "Home" ? V.y0 : V.y1);
    }
  });

  // =====================================================================================================
  // Cursor sobre el mapa: señalar, enfocar y girar un poco la maqueta
  // =====================================================================================================
  (function interaccion() {
    var abajo = null, girando = false;
    function xy(e) { var r = lamina.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    lienzo.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse") { abajo = { x: e.clientX, y: e.clientY, tipo: e.pointerType }; return; }
      abajo = { x: e.clientX, y: e.clientY, yaw: K.yaw, pitch: K.pitch, tipo: "mouse" };
      girando = false;
      lienzo.setPointerCapture(e.pointerId);
    });
    lienzo.addEventListener("pointermove", function (e) {
      if (abajo && abajo.tipo === "mouse") {
        var dx = e.clientX - abajo.x, dy = e.clientY - abajo.y;
        if (!girando && Math.hypot(dx, dy) > 5 && !S.intro && !S.camAnim) { girando = true; escondeFicha(); señala(null); }
        if (girando) {
          var f = camFinal();
          K.yaw = Math.max(f.yaw - 25, Math.min(f.yaw + 25, abajo.yaw + dx * 0.15));
          K.pitch = Math.max(28, Math.min(62, abajo.pitch - dy * 0.12));
          angulos(K); S.sucio = true; S.girado = true; pide();
        }
        return;
      }
      if (e.pointerType === "mouse" && !S.intro) {
        var p = xy(e), iso = queHay(p[0], p[1]);
        señala(iso);
        lienzo.classList.toggle("sobre", !!iso);
        if (iso) enseñaFicha(iso, p[0], p[1]); else escondeFicha();
      }
    });
    lienzo.addEventListener("pointerup", function (e) {
      if (abajo && !girando) {
        var p = xy(e);
        if (S.intro) terminaIntro();
        var iso = queHay(p[0], p[1]);
        if (Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) < 10) enfoca(iso);
      }
      abajo = null; girando = false;
    });
    lienzo.addEventListener("pointercancel", function () { abajo = null; girando = false; });
    lienzo.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse" && !abajo) { señala(null); escondeFicha(); }
    });
    lienzo.addEventListener("dblclick", function () {
      if (!CAM_BASE) return;
      S.girado = false;
      animaCam(S.foco ? camFoco(S.foco) : CAM_BASE, 600);
    });
  })();

  // =====================================================================================================
  // Bucle
  // =====================================================================================================
  var pedido = false, ultimo = 0;
  function pide() { if (!pedido) { pedido = true; requestAnimationFrame(cuadro); } }
  function calculaAlturas() { /* sin escala propia: el mosaico se adapta a cada país */ }
  function cuadro(ahora) {
    pedido = false;
    var dt = ultimo ? Math.min(0.1, (ahora - ultimo) / 1000) : 0.016;
    ultimo = ahora;
    S.sigue = false;
    var alfa = 1;

    if (S.intro) { alfa = pasoIntro(ahora); S.sigue = true; S.sucio = true; }
    if (S.camAnim) {
      var A = S.camAnim, k = clamp01((ahora - A.t0) / A.dur), e = enOut(k), C = {};
      ["yaw", "pitch", "escala", "cx", "cy", "grueso"].forEach(function (q) { C[q] = A.desde[q] + (A.hacia[q] - A.desde[q]) * e; });
      ponCam(C);
      if (k >= 1) S.camAnim = null; else S.sigue = true;
    }
    var V = S.vars[S.activa];
    if (V && S.tocando && !S.intro && ahora - S.inicio > 700) {
      S.t += dt * 100 / SEG_POR_SIGLO;
      if (S.t >= V.y1) {
        S.t = V.y1;
        // Rotación automática: al acabar el ciclo, pausa breve y pasa al tema siguiente desde su primer año.
        if (S.orden.length > 1) {
          if (!S.finCiclo) S.finCiclo = ahora;
          else if (ahora - S.finCiclo > 1800) {
            S.finCiclo = 0;
            elige(S.orden[(S.orden.indexOf(S.activa) + 1) % S.orden.length], true);
          }
        } else ponPlay(false);
      }
      actualizaTiempo();
    }
    if (S.tocando) S.sigue = true;
    S.mk = quieta ? 1 : 1 - Math.exp(-dt / (S.tocando ? 0.06 : 0.14));

    if (S.sucio) { pintaBase(alfa); if (!S.intro || ahora - S.t0 > T_GIRO0) colocaRotulos(); S.sucio = false; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);

    var enDibujo = S.intro && ahora - S.t0 < T_DIBUJO + 200;
    if (enDibujo && alfa < 1) {
      pintaDibujo(ahora);
      if (alfa > 0) { ctx.globalAlpha = alfa; pintaBordes(); ctx.globalAlpha = 1; }
    } else {
      var crece = V && S.datos && ahora >= S.inicio;
      ctx.save();
      recorteMapa(ctx);
      if (crece) {
        if (V.tema.forma === "bandas") pintaBandas(V, ahora);
        if (V.tema.forma === "flujos") pintaBalanza(V, ahora);
        pintaSinDato(V);
      }
      velo();
      pintaBordes();
      if (crece) {
        if (V.tema.forma === "mosaico") pintaMosaico(V, ahora);
        if (V.tema.forma === "puntos") pintaPuntos(V, ahora);
      }
      ctx.restore();
      if (crece) {
        if (V.tema.forma === "flujos") pintaFlujos(V, ahora);
        if (!quieta && ahora - S.inicio < 900 + paises.length * 40 + 100) S.sigue = true;
      }
      if (V && S.datos) actualizaFilas(dt);
    }
    if (S.sigue) pide(); else ultimo = 0;
  }

  // =====================================================================================================
  // Tamaño y encaje
  // =====================================================================================================
  function rel(r, lr) { return { l: r.left - lr.left, t: r.top - lr.top, r: r.right - lr.left, b: r.bottom - lr.top }; }
  function mide() {
    var lr = lamina.getBoundingClientRect();
    S.W = Math.max(1, Math.round(lr.width)); S.H = Math.max(1, Math.round(lr.height));
    S.dpr = Math.min(2, window.devicePixelRatio || 1);
    [lienzo, base].forEach(function (c) { c.width = Math.round(S.W * S.dpr); c.height = Math.round(S.H * S.dpr); });
    var movil = MEDIA_MOVIL ? MEDIA_MOVIL.matches : window.innerWidth <= 700;
    var cambia = movil !== S.movil;
    S.movil = movil;
    var h = rel(huecoEl.getBoundingClientRect(), lr);
    S.hueco = { l: h.l, r: h.r, t: h.t, b: h.b };
    S.rectPanel = rel(panel.getBoundingClientRect(), lr);
    S.rectTiempo = rel($("tiempo").getBoundingClientRect(), lr);
    var rt = temasEl.getBoundingClientRect();
    S.rectTemas = rt.height ? rel(rt, lr) : null;
    hazTrama();
    if (!paises.length) return;
    if (cambia || !Object.keys(rotulo).length) hazRotulos();
    Object.keys(rotulo).forEach(function (k) { rotulo[k].w = 0; });
    CAM_BASE = camReposo(); CAM_VUELTA = null;
    calculaAlturas();
    if (!S.intro) {
      S.camAnim = null;
      ponCam(S.foco ? camFoco(S.foco) : CAM_BASE);
    }
    if (S.datos && S.activa) { pintaCabecera(); mideFilas(); rankingHecho = ""; hazMarcas(); }
    S.sucio = true; pide();
  }
  var tRes = null;
  window.addEventListener("resize", function () { clearTimeout(tRes); tRes = setTimeout(mide, 80); });
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () { if (paises.length) { clearTimeout(tRes); tRes = setTimeout(mide, 60); } });
    ro.observe(huecoEl); ro.observe(filasEl);
  }

  // =====================================================================================================
  // Arranque
  // =====================================================================================================
  function fallo(msg) {
    var c = $("carga");
    c.textContent = t(msg); c.classList.add("fallo");
  }
  function arranca(topo, mundo) {
    var obj = topo.objects[Object.keys(topo.objects)[0]];
    var fc = topojson.feature(topo, obj);
    proy = d3.geoMercator().fitExtent([[-500, -560], [500, 560]], fc);
    proy.clipExtent([[-760, -720], [760, 720]]);
    fc.features.forEach(function (f, n) {
      var pr = f.properties || {}, iso = pr.iso3 || f.id;
      var anillos = anillosDe(proy, f);
      if (!anillos.length) return;
      var p = { iso: iso, nombre: t(pr.name || iso), anillos: anillos, h: 0, semilla: (n * 0.3819660113) % 1 };
      p.punto = puntoInterior(anillos);
      p.caja = cajaDe(anillos);
      repartoNorte(p);
      paises.push(p); porIso[iso] = p;
    });
    Ymin = Infinity; Ymax = -Infinity;
    paises.forEach(function (p) { Ymin = Math.min(Ymin, p.caja[1]); Ymax = Math.max(Ymax, p.caja[3]); });
    // Las formas crecen de sur a norte, como se dibujó el contorno.
    paises.slice().sort(function (a, b) { return a.punto[1] - b.punto[1]; }).forEach(function (p, i) { p.orden = i; });
    if (mundo && mundo.objects && mundo.objects.countries) {
      var mios = {};
      paises.forEach(function (p) { mios[p.nombre] = 1; });
      topojson.feature(mundo, mundo.objects.countries).features.forEach(function (f) {
        var g = f.geometry; if (!g) return;
        var polis = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        polis.forEach(function (c) {
          var pol = { type: "Polygon", coordinates: c }, cen = d3.geoCentroid(pol);
          if (cen[0] < -125 || cen[0] > -28 || cen[1] < -60 || cen[1] > 34) return;
          anillosDe(proy, pol).forEach(function (a) { contexto.push(a); });
        });
      });
    }
    var ret = d3.geoGraticule().extent([[-130, -62], [-20, 40]]).step([10, 10]);
    ret.lines().forEach(function (l) {
      var ec = l.coordinates.every(function (c) { return Math.abs(c[1]) < 1e-6; });
      anillosDe(proy, l).forEach(function (a) { reticula.push({ a: a, ecuador: ec }); });
    });
  }
  function alcance() {
    var isos = {}, y0 = Infinity, y1 = -Infinity;
    S.orden.forEach(function (id) {
      var V = S.vars[id];
      V.isos.forEach(function (iso) { isos[iso] = 1; });
      y0 = Math.min(y0, V.y0); y1 = Math.max(y1, V.y1);
    });
    var a = $("alcance");
    a.textContent = "";
    var b1 = el("b", null, t("{n} países", { n: Object.keys(isos).length })), b2 = el("b", null, y0 + "–" + y1);
    a.appendChild(b1); a.appendChild(document.createTextNode(", ")); a.appendChild(b2);
    a.appendChild(document.createTextNode("."));
    a.appendChild(el("span", "mas", t(" Cada cifra sale de la base de datos del atlas; las estimadas se señalan.")));
  }
  function arrancaDatos(res) {
    res.forEach(function (r) {
      var V = preparaTema(r.tema, r.d);
      if (V) S.vars[r.tema.id] = V;
    });
    S.orden = TEMAS.filter(function (T) { return S.vars[T.id]; }).map(function (T) { return T.id; });
    if (!S.orden.length) { fallo("No se han podido cargar los datos. Abre el visor para verlos."); return; }
    S.datos = true;
    S.activa = S.orden[0];
    var V = S.vars[S.activa];
    S.t = quieta ? V.y1 : V.y0;
    pintaIndice(); alcance(); pintaCabecera(); hazFilas(); hazMarcas(); pintaCurva();
    calculaAlturas();
    anioPintado = null; actualizaTiempo();
    S.inicio = quieta ? 0 : Math.max(performance.now(), S.t0 + T_CRECE);
    if (!quieta) ponPlay(true); else ponPlay(false);
    pide();
  }

  var pMeta = json(META).catch(function () { return null; });
  var pGeo = json(GEO), pMundo = json(MUNDO).catch(function () { return null; });
  // Los ficheros de cada tema, según metadata.json (dataFiles.annual de cada categoría).
  var pDatos = pMeta.then(function (meta) {
    S.meta = meta;
    if (meta && meta.fuente && meta.fuente.version) $("version").textContent = t("Datos v{v}", { v: meta.fuente.version });
    return Promise.all(TEMAS.map(function (T) {
      var cat = meta && Array.isArray(meta.categories) ? meta.categories.filter(function (c) { return c.id === T.cat; })[0] : null;
      if (meta && (!cat || cat.enabled === false)) return { tema: T, d: null };
      var fichero = cat && cat.dataFiles && cat.dataFiles.annual ? cat.dataFiles.annual : "data/" + T.cat + ".json";
      T.indOk = !!(cat && (cat.indicatorGroups || []).some(function (g) {
        return (g.indicators || []).some(function (i) { return i.id === T.ind && i.enabled !== false; });
      }));
      return json(fichero).then(function (d) { return { tema: T, d: d }; }, function () { return { tema: T, d: null }; });
    }));
  });
  Promise.all([pGeo, pMundo]).then(function (g) {
    arranca(g[0], g[1]);
    var listo = function () {
      raiz.classList.remove("cargando"); raiz.classList.add("listo");
      mide();
      S.t0 = performance.now();
      if (quieta) { S.intro = false; CAM_BASE = camReposo(); ponCam(CAM_BASE); }
      else { raiz.classList.add("dibujando"); raiz.classList.add("trazando"); }
      pide();
      pDatos.then(arrancaDatos);
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(listo, listo); else listo();
  }).catch(function (e) {
    fallo("No se ha podido cargar el mapa. Abre el visor para ver los datos.");
    if (window.console) console.warn(e);
  });
})();
