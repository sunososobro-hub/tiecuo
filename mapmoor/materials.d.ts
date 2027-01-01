/** Every material code there is. Codes are only ever added, never renamed or removed */
export declare const MaterialNames: readonly ["asphalt", "concrete", "paving_stones", "cobblestone", "dirt", "sand", "gravel", "wood", "rock", "grass", "soil", "manicured_grass", "garden", "forest_floor", "farmland", "water", "pitch", "cycleway", "helipad"];
export type MaterialName = typeof MaterialNames[number];
/** The codes a game may give to one object of its own */
export declare const ChoiceNames: readonly ["paving_stones", "concrete", "asphalt", "cobblestone", "grass", "soil", "sand", "rock"];
export type ChoiceName = typeof ChoiceNames[number];
/** "way/123" or "relation/123" -> material */
export type GroundChoices = Record<string, ChoiceName>;
export type PathType = 'roadway' | 'footway' | 'cycleway';
export type PathMaterial = 'asphalt' | 'concrete' | 'dirt' | 'sand' | 'gravel' | 'cobblestone' | 'wood';
/** The kind of object asked about: a line that is drawn as a path, or an area */
export type GroundKind = PathType | 'runway' | 'railway' | 'tramway' | 'pavement' | 'asphalt' | 'roadwayArea' | 'roadwayIntersection' | 'quay' | 'water' | 'pitch' | 'manicuredGrass' | 'garden' | 'construction' | 'buildingConstruction' | 'grass' | 'rock' | 'sand' | 'farmland' | 'helipad' | 'shrubbery' | 'forest' | 'harbour' | 'building' | 'buildingPart' | 
/** Made of what its neighbours say, see `typeGround` */
'ground';
export interface GroundQuery {
    kind: GroundKind;
    /** The tags of the object as the map has them: `surface`, and for a path its highway class as `pathType` or `highway` */
    tags?: Readonly<Record<string, unknown>>;
    /** "way/123"; leave out if the object cannot be named */
    object?: string | null;
    /** The game's table, handed over every time. Entries that are not valid are ignored */
    choices?: Readonly<Record<string, string>> | null;
    /**
     * For a footway or roadway: the material its line already has (`getPathParams(...).material`), or null for none.
     * Left out: a roadway reads it from the highway class in `tags`; a footway has none, as in vector tiles
     */
    pathMaterial?: PathMaterial | null;
    /** A `roadwayIntersection` only: what the roads that meet there are made of */
    intersectionMaterial?: 'asphalt' | 'concrete' | 'cobblestone' | null;
}
/** Which of the three picked the material */
export type GroundBasis = 'object' | 'surface' | 'default';
export interface GroundAnswer {
    /** null: this kind has no ground of its own */
    material: MaterialName | null;
    basis: GroundBasis;
}
export interface PathParams {
    type: PathType;
    material: PathMaterial;
    defaultLanes: number;
    defaultWidth?: number;
    defaultIsMarked: boolean;
}
export interface VectorTilePathParams extends PathParams {
    defaultOnewayLanes?: number;
}
/** A path of a vector tile (`pathType`, `surface`); null for a class that is not drawn */
export declare function getPathParams(tags: Readonly<Record<string, unknown>>): VectorTilePathParams | null;
/** The same for Overpass tags (`highway`, `surface`) */
export declare function getPathParamsFromTags(tags: Readonly<Record<string, unknown>>): PathParams | null;
/** A game's raw setting -> the valid entries of it. Anything that is not "way/123": "concrete" (a ChoiceName) is left out */
export declare function parseGroundChoices(raw: unknown): GroundChoices;
/** In this order: the game's choice for this very object, then the surface tag, then the usual material of the kind */
export declare function classifyGround({ kind, tags, object, choices, pathMaterial, intersectionMaterial }: GroundQuery): GroundAnswer;
