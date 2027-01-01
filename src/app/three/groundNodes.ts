import * as TSL from 'three/tsl';
import {Discard, If, sRGBTransferEOTF, vec4} from 'three/tsl';

/**
 * The ground functions of the whole map are those of partmoor `ground` (TSL form of its GROUND_GLSL), from the release the game chose.
 * Looked up when a shader is built, and kept by partmoor: a named function may be in a shader only once.
 */
const kit = (): any => Partmoor.groundNodes(TSL);

export const groundHash = (p: any): any => kit().groundHash(p);

/** Smooth noise 0..1, one bump per unit */
export const groundNoise = (p: any): any => kit().groundNoise(p);

/** Share of the upper ground, 0..1 */
export const groundBlend = (amount: any, heightBelow: any, heightAbove: any, soft: number): any =>
	kit().groundBlend(amount, heightBelow, heightAbove, soft);

/** Where on the ground a pixel is, in meters, and how that changes to the next pixels: samples inside a branch need it */
export interface GroundPlace {
	at: any;
	dx: any;
	dy: any;
	/** Meters one pixel covers */
	pixel: any;
}

export const getGroundPlace = (meters: any): GroundPlace => kit().groundPlace(meters);

/** The texture twice, turned and shifted, mixed by noise: no visible repeats. size: metres per tile */
export const groundTexture = (map: any, layer: any, place: GroundPlace, size: number): any => kit().groundTexture(map, layer, place, size);

/** Built-up land nobody looks after. x: concrete, y: weeds, z: brightness of the concrete */
export const groundYard = (at: any, concreteShare: any, pixel: any, joints?: object): any =>
	kit().groundYard(at, concreteShare, pixel, joints);

/** Distance in metres to a painted line, turned into its share of the pixel */
export const paintLine = (distance: any, halfWidth: number, pixelSize: any): any => kit().paintLine(distance, halfWidth, pixelSize);

/** The pictures and all the mixing are in sRGB, as in the old engine; light is not */
export const toLinear = (color: any): any => sRGBTransferEOTF(color);

export {Discard, If, vec4};
