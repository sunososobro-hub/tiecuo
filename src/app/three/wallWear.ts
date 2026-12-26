import {float, floor, Fn, If, mix, select, smoothstep, vec2, vec3} from 'three/tsl';
import {groundHash, groundNoise} from "~/app/three/groundNodes";

/**
 * What rain and years do to the outside of a house, from where it stands: no two walls get the same marks (issue #91).
 * The parts of the library are the same for every house, so marks drawn on them would show up again and again.
 */
export interface Wall {
	/** Meters: along the wall, up from the ground */
	at: any;
	/** A number of its own for each house, 0 to 1 */
	seed: any;
	/** 1 on the bare side walls, which nobody tiles; 0 on the front and the back */
	isSide: any;
	/** Meters one pixel covers */
	pixel: any;
}

/** What the paint of a side wall does to the bare cement of the model. The last is the red-brown paint against leaks */
const SidePaints: {upTo: number; tint: [number, number, number]}[] = [
	{upTo: 0.4, tint: [1, 1, 1]},
	{upTo: 0.62, tint: [1.13, 1.08, 0.98]},
	{upTo: 0.78, tint: [1.24, 1.23, 1.19]},
	{upTo: 0.9, tint: [0.86, 0.89, 0.89]},
	{upTo: 1, tint: [0.98, 0.7, 0.6]}
];

/** The color of the wall is multiplied by this */
export const getWallWear = Fn(([at, seed, isSide, pixel]: any[]) => {
	// Noise repeats nothing, so a shift is enough to give each house its own
	const own = at.add(vec2(floor(seed.mul(911)).mul(17), floor(seed.mul(577)).mul(5))).toVar();
	const near = smoothstep(0.02, 0.12, pixel).oneMinus().toVar();
	const cloud = groundNoise(own.div(vec2(2.7, 2.1))).mul(0.6).add(groundNoise(own.div(0.8).add(31)).mul(0.4)).toVar();
	// Water runs down in narrow threads that fade on their way
	const thread = groundNoise(vec2(own.x.mul(5.5), own.y.mul(0.22))).mul(0.65)
		.add(groundNoise(vec2(own.x.mul(17), own.y.mul(0.5).add(9))).mul(0.35));
	const wet = smoothstep(0.35, 0.8, groundNoise(own.div(vec2(3.3, 5.1)).add(77)));
	const foot = smoothstep(0.9, 0, at.y.add(cloud.sub(0.5)));
	const color = vec3(cloud.mul(0.14).add(0.93)).toVar();
	const mould = vec3(0.5, 0.52, 0.47);

	color.mulAssign(mix(vec3(1), mould, smoothstep(0.58, 0.86, thread).mul(wet.mul(0.7).add(0.15)).mul(mix(0.45, 1, isSide))));
	color.mulAssign(mix(vec3(1), vec3(0.72, 0.7, 0.66), foot.mul(0.6)));

	If(isSide.greaterThan(0.5), () => {
		const paint = SidePaints.slice(0, -1).reduceRight(
			(rest: any, {upTo, tint}) => select(seed.lessThan(upTo), vec3(...tint), rest), vec3(...SidePaints[SidePaints.length - 1].tint)
		);
		const flake = groundNoise(own.div(1.6).add(140)).mul(0.62).add(groundNoise(own.div(0.33).add(12)).mul(0.26))
			.add(groundNoise(own.div(0.09).add(63)).mul(0.12)).toVar();
		// Paint that came off shows the cement; its rim is a little lighter. On some houses it still holds nearly everywhere
		const hold = mix(0.61, 0.76, groundHash(vec2(seed.mul(7919), 8))).toVar();
		const bare = smoothstep(hold, hold.add(0.02), flake).toVar();
		const rim = smoothstep(hold.sub(0.015), hold, flake).mul(bare.oneMinus()).mul(near);
		const damp = smoothstep(0.55, 0.85, groundNoise(own.div(vec2(4.2, 2.6)).add(201)));
		const grain = groundNoise(own.div(0.05)).mul(0.5).add(groundNoise(own.div(0.16).add(5)).mul(0.5)).sub(0.5);

		color.mulAssign(mix(paint, vec3(0.88, 0.86, 0.82), bare));
		color.mulAssign(rim.mul(0.12).add(1));
		color.mulAssign(mix(vec3(1), vec3(0.7, 0.71, 0.66), damp.mul(0.75)));
		color.mulAssign(grain.mul(near).mul(0.16).add(1));
	});

	return color;
}).setLayout({
	name: 'wallWear', type: 'vec3', inputs: [
		{name: 'at', type: 'vec2'}, {name: 'seed', type: 'float'}, {name: 'isSide', type: 'float'}, {name: 'pixel', type: 'float'}
	]
});

/** From where a house stands (meters), the same in every session */
export const getHouseSeed = (place: any): any => groundHash(floor(place.mul(0.5)).add(3000)).mul(float(0.999));
