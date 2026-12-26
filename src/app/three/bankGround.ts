import {float, If, mix, smoothstep, vec2, vec3} from 'three/tsl';
import {getGroundPlace, groundNoise, groundTexture} from './groundNodes';

/** The leaf litter in LandPictures, and how light it is on average */
const LitterLayer = 5;
const LitterLight = 0.3;

/**
 * A slope that nobody built on is overgrown (#297). Near by it is dark earth with dead leaves and low green, for the plants of
 * bank.ts to stand on; from where those are left out the same colors make tufts and bushes, light and dark.
 * at: place in meters, slope: rise per meter towards x and z, away: meters from the camera. Color in sRGB
 */
export function getBankGround(land: any, at: any, height: any, slope: any, away: any): {color: any; amount: any} {
	// A wide and ragged way from the level land
	const steepness = slope.length().add(groundNoise(at.div(19).add(19)).sub(0.5).mul(0.1))
		.add(groundNoise(at.div(4.3).add(64)).sub(0.5).mul(0.07));
	const amount = smoothstep(0.04, 0.2, steepness).toVar();
	const color = vec3(0).toVar();

	If(amount.greaterThan(0), () => {
		const place = getGroundPlace(at);
		// What is smaller than a pixel only flickers
		const seen = (size: number): any => smoothstep(size * 0.25, size * 0.9, place.pixel).oneMinus();
		const patch = (size: number, shift: number): any =>
			mix(float(0.5), groundNoise(at.div(size).add(shift)), seen(size)).toVar();
		const dry = smoothstep(900, 2600, height).mul(0.6).add(0.1);
		const wide = patch(23, 7);
		const middle = patch(6.5, 45);
		const small = patch(2.1, 71);
		const tuft = patch(0.7, 13);

		const grass = mix(vec3(0.27, 0.33, 0.14), vec3(0.38, 0.4, 0.18), wide.mul(0.5).add(small.mul(0.5)));
		const straw = mix(grass, vec3(0.45, 0.41, 0.21), dry.add(middle.sub(0.5).mul(0.6)).clamp(0, 1).mul(0.75));
		const bush = mix(vec3(0.17, 0.23, 0.1), vec3(0.3, 0.37, 0.16), tuft.mul(0.75).add(small.mul(0.25)));
		// Bushes stand in groups with a hard edge, and throw a little shadow to the north
		const bushAt = (shift: any): any => groundNoise(at.add(shift).div(6.5).add(45)).mul(0.4)
			.add(groundNoise(at.add(shift).div(2.1).add(71)).mul(0.42)).add(wide.mul(0.18));
		const high = bushAt(vec2(0)).toVar();
		const edge = place.pixel.mul(0.06).add(0.025);
		const bushy = smoothstep(edge.negate(), edge, high.sub(0.555));
		const shaded = smoothstep(edge.negate(), edge, bushAt(vec2(-0.9, 0.3)).sub(0.555)).mul(bushy.oneMinus());
		const round = high.sub(bushAt(vec2(-0.7, 0.2))).mul(3).add(1).clamp(0.7, 1.3);
		const grown = mix(straw.mul(tuft.mul(0.6).add(0.66)), bush.mul(round), bushy.mul(0.9))
			.mul(middle.mul(0.3).add(0.83)).mul(shaded.mul(0.4).oneMinus()).toVar();

		const litter = groundTexture(land, LitterLayer, place, 2.4).rgb.dot(vec3(0.3, 0.6, 0.1)).div(LitterLight);
		const earth = mix(vec3(0.27, 0.21, 0.14), vec3(0.33, 0.28, 0.18), middle).mul(litter.mul(0.8).add(0.2));
		const open = smoothstep(0.35, 0.7, small.mul(0.6).add(tuft.mul(0.4)));
		const near = mix(earth, grown.mul(0.72), open.mul(0.55).add(0.15));

		color.assign(mix(near, grown, smoothstep(10, 60, away)));
	});

	return {color, amount};
}
