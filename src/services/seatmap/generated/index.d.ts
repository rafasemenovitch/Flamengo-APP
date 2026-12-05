import type { StadiumSpec, Surroundings } from '../types';

/** Especificações dos estádios com mapa de compra, por id do local da partida. */
export declare const specs: Record<string, StadiumSpec>;
/** Vizinhança recortada de cada estádio (OpenStreetMap), quando existe. */
export declare const surroundings: Record<string, Surroundings>;
