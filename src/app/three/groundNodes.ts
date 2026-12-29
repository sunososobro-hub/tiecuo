import * as TSL from 'three/tsl';
import {Discard, float, If, mix, smoothstep, sRGBTransferEOTF, vec3, vec4} from 'three/tsl';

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
export const groundYard = (at: any, concreteShare: any, pixel: any): any => kit().groundYard(at, concreteShare, pixel);

/** Distance in metres to a painted line, turned into its share of the pixel */
export const paintLine = (distance: any, halfWidth: number, pixelSize: any): any => kit().paintLine(distance, halfWidth, pixelSize);

/** The pictures and all the mixing are in sRGB, as in the old engine; light is not */
export const toLinear = (color: any): any => sRGBTransferEOTF(color);

export {Discard, If, vec4};

/** Big dark and damp patches on paved ground (#503). Multiplies its color; strength 0 leaves it clean */
export function groundGrime(at: any, strength: any): any {
	const big = smoothstep(0.45, 0.8, groundNoise(at.div(5.3).add(91)).mul(0.65).add(groundNoise(at.div(1.6).add(7)).mul(0.35)));
	const spot = smoothstep(0.66, 0.82, groundNoise(at.div(0.55).add(143)));

	return mix(vec3(1), vec3(0.74, 0.72, 0.67), big.mul(0.7).add(spot.mul(0.45)).mul(strength).min(1));
}
