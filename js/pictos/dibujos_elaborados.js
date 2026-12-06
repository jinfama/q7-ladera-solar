// Pictogramas nuevos (lote elaborados), Atlas Agrario de América Latina, 3-dic-2026. En el estilo de agro.js.
// Juan (3-dic-2026): «en bilateral veo… muchos productos no tienen logo». Los derivados con una sola materia prima
// llevan el dibujo de esa materia (tabla de latam.js); estos tres son para las partidas mezcladas del comercio, y
// dicen solo lo que la partida es: una bebida, una conserva o preparado, un pienso. No dibujan ningún cultivo.
import { ov, tallas } from './trazo.js';

export const DIBUJOS = {
  botella: {
    n: 'Bebidas', g: 'cultivo',
    p: [
      'M14 2.4H18V4.4H17.6V9.2C17.6 10.8 22.6 11.8 22.6 15.6V27.8C22.6 29.1 21.8 29.8 20.6 29.8H11.4'
      + 'C10.2 29.8 9.4 29.1 9.4 27.8V15.6C9.4 11.8 14.4 10.8 14.4 9.2V4.4H14Z',
    ],
    h: 'M11.2 17.2H20.8V24.2H11.2Z' + tallas([12.6, 5.2, 16.4, 5.2, 0, 0.45]),
    t: tallas([11.2, 26.2, 11.2, 28.2, 0, 0.45], [12.2, 13.4, 13.6, 12, 0, 0.45]),
  },
  conserva: {
    n: 'Conservas y preparados', g: 'cultivo',
    p: [
      'M10 9.6H22C24.4 11.2 25 13.2 25 16.2V26.4C25 28.4 23.8 29.6 21.8 29.6H10.2C8.2 29.6 7 28.4 7 26.4V16.2'
      + 'C7 13.2 7.6 11.2 10 9.6Z',
      'M8.4 3.4H23.6V8H8.4Z',
    ],
    // Etiqueta abierta con una fruta de tinta dentro (evenodd: el óvalo dentro del hueco vuelve a dar tinta).
    h: 'M9.4 16.2H22.6V24.6H9.4Z' + ov(16, 20.6, 2.6) + tallas([17, 16.9, 19.2, 15.4, 0, 0.5]),
    t: tallas([8.8, 25.8, 8.8, 27.8, 0, 0.45]),
    d: tallas([10.4, 5.7, 21.6, 5.7, 0, 0.45]),
  },
  pienso: {
    n: 'Piensos', g: 'cultivo',
    p: [
      'M11.2 8.2C8.8 10.6 5.6 14.6 5.6 20.6C5.6 26.6 9.4 29.6 16 29.6C22.6 29.6 26.4 26.6 26.4 20.6'
      + 'C26.4 14.6 23.2 10.6 20.8 8.2Z',
      'M11.8 8.4L9.6 2.8C12.2 3.8 14 4.2 16 4.2C18 4.2 19.8 3.8 22.4 2.8L20.2 8.4Z',
    ],
    // Atadura abierta bajo la boca y dos franjas impresas en la panza (tres granos parecían una cara).
    h: tallas([10.4, 10.2, 21.6, 10.2, 0, 0.8], [7.6, 18.2, 24.4, 18.2, 0.5, 0.75], [7.4, 22.4, 24.6, 22.4, 0.5, 0.75]),
    t: tallas([8.4, 13.6, 7.6, 16.4, -0.4, 0.45], [12, 26.8, 20, 26.8, 0.6, 0.45]),
  },
};
