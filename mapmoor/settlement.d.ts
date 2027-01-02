import type { Surroundings } from './neighbours';
/** 'town': streets with sidewalks. 'village': a group of houses along a road. 'none': no such group here */
export type Settlement = 'town' | 'village' | 'none';
/** What the map itself says of a road or a place. The first that answers counts, before anything is measured */
export interface SettlementHint {
    /** Of the road: true where the map has a sidewalk, false where it says that there is none. Left out: it does not say */
    sidewalk?: boolean | null;
    /** The `landuse` tag of the ground the place is on */
    landuse?: string | null;
}
/** All distances in meters */
export interface SettlementRules {
    /** What the map's own word means. What is left out (or null) is measured. `residential` is one of them: villages are tagged so too */
    sidewalk: {
        yes: Settlement | null;
        no: Settlement | null;
    };
    landuse: Readonly<Record<string, Settlement | null>>;
    /** Roads and houses are counted this far around */
    reach: number;
    /** What is so near to such a place is town too: the last street before a river or a park. Together with `reach` no more than one tile */
    edge: number;
    /** Kilometers of street for each square kilometer, and the share of the ground with a building on it, that are a town beyond doubt */
    fullRoads: number;
    fullBuildings: number;
    /** A town from here on: 1 is both of the above, and either makes up for some of the other */
    town: number;
    /**
     * A tile that is this much of a town all by itself is one from edge to edge and needs to ask nobody: in the middle of a city nothing more has
     * to be read. Well above `town`, as a single village can fill a good part of a tile
     */
    fullTile: number;
    /** A village: so many buildings within so many meters */
    villageReach: number;
    villageBuildings: number;
    /** By what kind of district the game says a place is in (`getRegion`): so much is added to `town`. It never decides alone */
    region: Readonly<Record<string, number>>;
}
export declare const getSettlementDefaults: () => SettlementRules;
/** A piece of ground the map says something about, as `landUses` of the tile reader. Map units of the tile */
export interface SettlementLandUse {
    descriptor: {
        landUse: string;
    };
    rings: readonly {
        nodes: readonly {
            x: number;
            y: number;
        }[];
    }[];
}
export interface SettlementOptions {
    /**
     * The `landuse` areas of the tile (#155): a place in one of them that `rules.landuse` names is what that says, as with the `landuse` of a hint.
     * Left out: as if the map said nothing
     */
    landUses?: readonly SettlementLandUse[] | null;
    /** What is left out stays as in `getSettlementDefaults` */
    rules?: Partial<SettlementRules>;
    /** The kind of district a place is in, a name in `rules.region`; map units of the tile (x north, z east). Has to be the same whichever tile asks */
    getRegion?: ((x: number, z: number) => string | null) | null;
}
export interface SettlementMap {
    /** Map units of the tile. With a hint, that comes first */
    getAt(x: number, z: number, hint?: SettlementHint | null): Settlement;
    /** How much of a town it is: `rules.town` and more is one */
    getScore(x: number, z: number): number;
}
interface NearTile {
    dx: number;
    dy: number;
    surroundings: Surroundings;
}
/**
 * The tiles whose `getSurroundings` the answers of a tile depend on, each as [how many to the east, how many to the south]. A tile without a
 * street, or in the middle of a city, needs none
 */
export declare function getSettlementTilesToAsk(own: Surroundings, tileY: number, options?: SettlementOptions): [dx: number, dy: number][];
/**
 * What the places of a tile are. To be worked out from the tile as it was read, before houses are cut or quays laid: that is what the tiles
 * around see of it. `around`: the tiles `getSettlementTilesToAsk` named, those that could not be read left out
 */
export declare const getSettlement: ({ own, around, tileY, ...options }: {
    own: Surroundings;
    around?: readonly NearTile[];
    tileY: number;
} & SettlementOptions) => SettlementMap;
export {};
