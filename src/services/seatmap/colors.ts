/**
 * Cores de estado das cadeiras, iguais na cena (three.js) e na interface (legenda). As cores das
 * cadeiras livres não estão aqui: são as reais do estádio, na paleta da especificação.
 */
/** Amostra da ocupada (a cena apaga a cor real de cada cadeira; a legenda usa este cinza médio). */
export const SEAT_TAKEN = '#5A5A5F';
/** Reservada por outra pessoa. */
export const SEAT_RESERVED = '#9C9CA2';
/** Vaga de cadeirante (plataforma). */
export const SEAT_ACCESSIBLE = '#EDEFF2';

/**
 * Cadeiras no mapa de compra (mapa do estádio), por tema: as mesmas na legenda do app e no estilo
 * do mapa (map/tools/build-styles.ts lê daqui). Livre num vermelho médio (mais forte que o das
 * áreas), ocupada cinza, cadeirante azul; "sua escolha" é o vermelho do app.
 */
export const SEAT_MAP = {
  light: { free: '#EC8E9B', taken: '#C9CACF', accessible: '#3F6FA0' },
  dark: { free: '#EE9AA6', taken: '#45464E', accessible: '#5F8FC4' },
} as const;

/**
 * Áreas de venda (setores e blocos à venda): vermelho claro com contorno preto, no mapa e nos
 * desenhos da compra pela lista.
 */
export const AREA_MAP = {
  light: { fill: '#F2B4BC', line: '#141416', off: '#D8D9DD', soldOut: '#B4B5BB', pitch: '#79A66B' },
  dark: { fill: '#E9A3AD', line: '#0A0A0B', off: '#3A3A41', soldOut: '#2E2E34', pitch: '#3E6A3A' },
} as const;
