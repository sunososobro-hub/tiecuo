/** Meters are meters on the ground. What the map stretches (Mercator) comes in with the scales */
export interface SnowRules {
    /** Snow begins here on open, flat ground: meters above the sea. Left out or null: there is none, and nothing is worked out */
    line?: number | null;
    /** That many meters above the line the ground is covered */
    edge: number;
    /** Where the sun stands at noon, degrees clockwise from north: 180 north of the tropics, 0 south of them */
    sun: number;
    /** Meters a wall would have its line higher on the side of the sun, and lower on the other. A slope has its share of that */
    aspect?: number;
    /** Meters the line is lower in a deep gully and higher on a sharp ridge */
    hollow?: number;
    /** Share the wind takes from a sharp ridge, however high it is. 0 to 1 */
    blown?: number;
    /** Meters around a place that tell a gully from a ridge */
    reach?: number;
    /** Rise per meter at which snow begins to slide off, and at which none is left */
    steep?: readonly [number, number];
}
/** What is used where the rules say nothing */
export declare const SnowDefaults: {
    readonly aspect: 250;
    readonly hollow: 250;
    readonly blown: 0.5;
    readonly reach: 90;
    readonly steep: readonly [0.9, 1.6];
};
/** `SnowDefaults`, for a game that got this code at run time */
export declare function getSnowDefaults(): typeof SnowDefaults;
/** The two kinds of meters, both asked for so that they cannot be mixed up unnoticed */
export interface LandScales {
    /** Map units in a meter on the ground: `1 / cos(latitude)` on a Mercator map */
    scale: number;
    /** What a meter is in the heights: 1 as surveys and height tiles have them, `scale` where they are stretched along with the map */
    heightScale: number;
    /** Map units from one height to the next. Slopes are measured over that, so a place and a picture agree only with the same spacing */
    spacing: number;
}
export interface LandPlace extends LandScales {
    /** To the north */
    x: number;
    /** To the east */
    z: number;
    /** null or NaN where it is not known */
    getHeight: (x: number, z: number) => number | null;
}
export interface LandTile extends LandScales {
    /** Heights along a side of the tile */
    size: number;
    /**
     * Its heights (0, 0) and those of the tiles around it, as many to the east and to the south; rows from north to south, each
     * from west to east. null: not there, and the edge on that side is a guess until it is
     */
    getTile: (east: number, south: number) => ArrayLike<number> | null;
    /** Pixels of the neighbors to have around the picture, so that it can be read smoothly up to the edge. 0 when left out */
    border?: number;
}
export interface SnowMap {
    /** Pixels along a side, the border included */
    size: number;
    /** How much of the ground is covered, 0 to 255, in the order of the heights */
    amount: Uint8Array;
}
export interface LandForm {
    /** Rise per meter */
    slope: number;
    /** 1 in a deep gully, -1 on a sharp ridge, 0 on a slope without either */
    hollow: number;
}
export interface LandFormMap {
    size: number;
    /** Two numbers a pixel: the slope, 255 for `MostSlope` and more, and the hollow, 128 for 0 and 1 to 255 for -1 to 1 */
    form: Uint8Array;
}
/** What 255 stands for in the slopes of `LandFormMap`. Rise per meter */
export declare const MostSlope = 2.55;
/** How much of the ground there is covered, 0 to 1. Where the height is not known: 0 */
export declare function getSnowAmount(place: LandPlace, rules: SnowRules): number;
/** The shape of the land that the snow goes by, for what else depends on it, as bare rock. null where the height is not known */
export declare function getLandForm(place: LandPlace, reach?: number): LandForm | null;
/**
 * The same as `getSnowAmount` at every height of a tile, as a picture for a shader.
 * null: no line, or no snow anywhere on it, which most tiles find out by looking at their own heights once
 */
export declare function createSnowMap(tile: LandTile, rules: SnowRules): SnowMap | null;
/** The same as `getLandForm` at every height of a tile. Where the height is not known it is flat. null without the tile itself */
export declare function createLandFormMap(tile: LandTile, reach?: number): LandFormMap | null;
