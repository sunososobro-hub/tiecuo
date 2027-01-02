export * from './materials';
export * from './neighbours';
export * from './settlement';
export * from './placement';
export * from './snow';
export * from './forestTypes';
export * from './tones';
export * from './forestRoom.js';
export * from './vector.js';
export * from './earthworks.js';
export * from './terrain.js';
export * from './roads.js';
export * from './buildings.js';
export * from './shore.js';
export * from './bridges.js';
export * from './motorways.js';
export * from './places.js';
export declare const version: string;
export declare const build: string;
export interface MapmoorInfo {
    name: 'mapmoor';
    version: string;
    build: string;
    /** Has to be visible wherever the map is */
    attribution: string;
}
/** Which copy is running, and the credit the map data asks for */
export declare function mapmoorInfo(): MapmoorInfo;
