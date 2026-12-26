import {float, If, mix, smoothstep, vec2, vec3} from 'three/tsl';
import {getGroundPlace, groundNoise, groundTexture} from './groundNodes';

/** Where the two rock pictures are in LandPictures, and how light each is on average */
const CliffLayer = 7;
const LayeredLayer = 8;
const CliffLight = 0.55;
const LayeredLight = 0.45;

/**
 * Steep land (#283): a picture laid from above is pulled into stripes there, so rock and bare earth are laid from
 * the two sides instead. at: place in meters, height: meters, slope: rise per meter towards x and z,
 * open: 0 where the ground is built on. Returns the color (sRGB) and how much of it is steep.
 */
export function getSteepGround(land: any, at: any, height: any, slope: any, open: any): {color: any; amount: any} {
	// The wall facing x shows z and height, the wall facing z shows x and height
	const alongX = getGroundPlace(vec2(at.y, height).toVar());
	const alongZ = getGroundPlace(vec2(at.x, height).toVar());
	// A wide ragged way from one to the other, so there is no line
	const steepness = slope.length().add(groundNoise(at.div(13).add(27)).sub(0.5).mul(0.35))
		.add(groundNoise(at.div(3.1).add(51)).sub(0.5).mul(0.15));
	const amount = smoothstep(0.45, 1.1, steepness).mul(open).toVar();
	const color = vec3(0).toVar();

	If(amount.greaterThan(0), () => {
		const weights = slope.mul(slope).toVar();
		const facingX = weights.x.div(weights.x.add(weights.y).max(0.0001)).toVar();
		// Only the light and dark of the pictures is used: the whole wall is one kind of stone
		const picture = (layer: number, size: number, average: number): any => mix(
			groundTexture(land, layer, alongZ, size), groundTexture(land, layer, alongX, size), facingX
		).rgb.dot(vec3(0.3, 0.6, 0.1)).div(average);
		// Where the rock lies in beds and where it is broken, in large patches
		const layered = smoothstep(0.4, 0.6, groundNoise(at.div(37).add(63)));
		const face = mix(picture(CliffLayer, 11, CliffLight), picture(LayeredLayer, 9, LayeredLight), layered);
		const stone = face.mul(mix(float(1), picture(CliffLayer, 2.7, CliffLight), 0.4));
		// Bare earth between the rock, in large patches
		const rocky = smoothstep(0.3, 0.7, groundNoise(at.div(21).add(14)).mul(0.6)
			.add(groundNoise(vec2(at.x.add(at.y).div(17), height.div(5))).mul(0.4))).toVar();
		const earth = vec3(0.49, 0.4, 0.29);
		const rock = vec3(0.45, 0.43, 0.39);

		color.assign(mix(earth, rock, rocky).mul(stone));
	});

	return {color, amount};
}
