import {
	bitXor, Discard, dFdx, dFdy, float, floor, Fn, fract, fwidth, If, ivec2, mix, smoothstep, sRGBTransferEOTF, texture, uint, uvec2, vec2, vec3, vec4
} from 'three/tsl';

/** `chunks/ground.glsl` (GROUND_GLSL of partmoor) in the shader language of three.js, so that both engines draw the same ground */

export const groundHash = Fn(([p]: any[]) => {
	const q = uvec2(ivec2(p)).mul(uvec2(1597334673, 3812015801)).toVar();
	const n = bitXor(q.x, q.y).mul(uint(1597334673));

	return float(n.shiftRight(uint(8))).div(16777215);
}).setLayout({name: 'groundHash', type: 'float', inputs: [{name: 'p', type: 'vec2'}]});

/** Smooth noise 0..1, one bump per unit */
export const groundNoise = Fn(([p]: any[]) => {
	const i = floor(p).toVar();
	const f = fract(p).toVar();

	f.assign(f.mul(f).mul(f.mul(-2).add(3)));

	return mix(
		mix(groundHash(i), groundHash(i.add(vec2(1, 0))), f.x),
		mix(groundHash(i.add(vec2(0, 1))), groundHash(i.add(vec2(1, 1))), f.x),
		f.y
	);
}).setLayout({name: 'groundNoise', type: 'float', inputs: [{name: 'p', type: 'vec2'}]});

/** Share of the upper ground, 0..1 */
export function groundBlend(amount: any, heightBelow: any, heightAbove: any, soft: number): any {
	const d = float(heightAbove).sub(heightBelow).add(float(amount).mul(2).sub(1).mul(1 + soft));

	return smoothstep(-soft, soft, d);
}

/** Where on the ground a pixel is, in meters, and how that changes to the next pixels: samples inside a branch need it */
export interface GroundPlace {
	at: any;
	dx: any;
	dy: any;
	/** Meters one pixel covers */
	pixel: any;
}

export function getGroundPlace(meters: any): GroundPlace {
	return {
		at: meters,
		dx: dFdx(meters).toVar(),
		dy: dFdy(meters).toVar(),
		pixel: fwidth(meters).length().toVar()
	};
}

const turn = (v: any): any => vec2(v.y, v.x.negate()).mul(0.83);

/** The texture twice, turned and shifted, mixed by noise: no visible repeats. size: metres per tile */
export function groundTexture(map: any, layer: any, {at, dx, dy}: GroundPlace, size: number): any {
	const a = at.div(size).toVar();
	const gx = dx.div(size);
	const gy = dy.div(size);

	return mix(
		texture(map, a).depth(layer).grad(gx, gy),
		texture(map, turn(a).add(0.37)).depth(layer).grad(turn(gx), turn(gy)),
		smoothstep(0.35, 0.65, groundNoise(a.mul(0.45)))
	).toVar();
}

/** Built-up land nobody looks after. x: concrete, y: weeds, z: brightness of the concrete */
export function groundYard(at: any, concreteShare: any, pixel: any): any {
	const big = groundNoise(at.div(23)).mul(0.6)
		.add(groundNoise(at.div(9).add(40)).mul(0.28))
		.add(groundNoise(at.div(2.3).add(80)).mul(0.12));
	const concrete = smoothstep(-0.02, 0.02, big.sub(mix(0.75, 0.25, concreteShare)));
	const weeds = groundNoise(at.div(5.5).add(11)).mul(0.65).add(groundNoise(at.div(1.3).add(60)).mul(0.35)).toVar();
	const near = smoothstep(0.04, 0.25, pixel).oneMinus();
	const slab = fract(at.div(3.6)).sub(0.5).abs().mul(3.6).toVar();
	const joint = smoothstep(0.01, pixel.max(0.025).add(0.01), slab.x.max(slab.y).oneMinus().add(0.8)).oneMinus().toVar();
	const tone = smoothstep(0.45, 0.8, groundNoise(at.div(4).add(25))).mul(0.22)
		.add(groundNoise(at.div(0.7)).mul(0.1))
		.add(groundHash(floor(at.div(3.6).add(0.5))).mul(0.1)).oneMinus();
	const growth = joint.mul(near).mul(smoothstep(0.5, 0.66, weeds)).mul(0.85);

	return vec3(
		concrete.mul(growth.oneMinus()),
		smoothstep(0.3, 0.75, weeds),
		mix(tone, tone.mul(0.6), joint.mul(near))
	).toVar();
}

/** Distance in metres to a painted line, turned into its share of the pixel */
export function paintLine(distance: any, halfWidth: number, pixelSize: any): any {
	const soft = pixelSize.mul(0.7).max(0.012);

	return smoothstep(soft.negate().add(halfWidth), soft.add(halfWidth), distance).oneMinus()
		.mul(float(halfWidth * 2).div(pixelSize.max(0.001)).min(1));
}

/** The pictures and all the mixing are in sRGB, as in the old engine; light is not */
export const toLinear = (color: any): any => sRGBTransferEOTF(color);

export {Discard, If, vec4};

/** Big dark and damp patches on paved ground (#503). Multiplies its color; strength 0 leaves it clean */
export function groundGrime(at: any, strength: any): any {
	const big = smoothstep(0.45, 0.8, groundNoise(at.div(5.3).add(91)).mul(0.65).add(groundNoise(at.div(1.6).add(7)).mul(0.35)));
	const spot = smoothstep(0.66, 0.82, groundNoise(at.div(0.55).add(143)));

	return mix(vec3(1), vec3(0.74, 0.72, 0.67), big.mul(0.7).add(spot.mul(0.45)).mul(strength).min(1));
}
