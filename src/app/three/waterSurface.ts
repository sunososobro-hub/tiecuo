import {
	atan, attribute, cos, dFdx, dFdy, Discard, float, floor, fract, fwidth, If, mix, select, sin, smoothstep, texture, varying, vec2, vec3
} from 'three/tsl';
import type {WaterBank} from "~/app/three/waterBank";
import {groundNoise} from "~/app/three/groundNodes";

// Water that runs downstream (#248): ripples, streaks and foam drawn out along the river, carried by the current.
// partmoor's `water` has one direction for the whole surface and shaders for WebGLRenderer, so this is the map's own

/** The pattern is laid along one of so many directions, and blended over to the next one where the river turns */
const Directions = 16;
/** Seconds after which a patch of the pattern starts anew; two of them take turns, half a period apart */
const Period = 4;
/** Along and across the river, meters: how large the ripple picture is laid */
const Swell = vec2(26, 7);
const Ripple = vec2(7.5, 2.3);
/** Meters per second on level ground, and how much faster per root of the slope */
const LevelSpeed = 0.55;
const SlopeSpeed = 4.6;

/** The picture is a gentle one: how far its light and dark are drawn apart */
const Contrast = 2.2;

interface RunningWater {
	/** 0 still, 1 a river */
	current: any;
	/** Slope of the surface, x and z in the world */
	ripples: any;
	/** -1 to 1, light and dark streaks */
	streaks: any;
	/** 0 to 1, white water */
	foam: any;
	/** 0 on level ground, 1 broken up all over */
	rough: any;
}

/**
 * @param at meters, as the patterns on the ground
 * @param shore meters to the bank
 * @param pixel meters one pixel covers
 */
function getRunningWater(picture: any, at: any, shore: any, pixel: any, time: any): RunningWater {
	// Bytes, 128 for 0: see packGround
	const flow = varying(attribute('flow', 'vec4').mul(255).sub(128).div(127)).toVar();
	const current = smoothstep(0.03, 0.5, flow.xy.length()).toVar();
	const ripples = vec2(0).toVar();
	const streaks = float(0).toVar();
	const foam = float(0).toVar();
	const rough = float(0).toVar();
	// Taken out here: inside a branch they are not allowed, and at the seams of the pattern they would be wrong
	const dx = dFdx(at).toVar();
	const dy = dFdy(at).toVar();

	If(current.greaterThan(0), () => {
		const steepness = flow.z.max(0).toVar();
		// Slower along the bank. The middle of a brook counts as 4 m from it, see shores.ts
		const middle = smoothstep(-0.5, 4, shore).toVar();
		const speed = steepness.mul(SlopeSpeed).add(LevelSpeed).mul(mix(0.4, 1, middle)).toVar();
		const turn = atan(flow.y, flow.x).div(Math.PI * 2).mul(Directions).toVar();
		const sector = floor(turn).toVar();
		const toNext = smoothstep(0.15, 0.85, turn.sub(sector)).toVar();
		// Not everywhere at once, or the whole river would pulse
		const clock = time.div(Period).add(groundNoise(at.div(23).add(7)).mul(2)).toVar();
		const lights = float(0).toVar();
		const power = float(0).toVar();

		for (const side of [0, 1]) {
			const angle = sector.add(side).mul(Math.PI * 2 / Directions).toVar();
			const along = vec2(cos(angle), sin(angle)).toVar();
			const across = vec2(along.y.negate(), along.x).toVar();
			const turned = (v: any): any => vec2(v.dot(along), v.dot(across));
			const place = turned(at).toVar();
			const [stepX, stepY] = [turned(dx).toVar(), turned(dy).toVar()];

			for (const half of [0, 0.5]) {
				const phase = fract(clock.add(half)).toVar();
				const round = floor(clock.add(half)).toVar();
				const weight = phase.mul(2).sub(1).abs().oneMinus().mul(side === 0 ? toNext.oneMinus() : toNext).toVar();
				// Every round another part of the picture, or the same ripples would come back
				const carried = place.sub(vec2(speed.mul(phase.sub(0.5)).mul(Period), 0)).toVar();
				const read = (size: any, drift: any): any => texture(picture, carried.div(size).add(round.mul(drift)))
					.grad(stepX.div(size), stepY.div(size)).xy.mul(2).sub(1).toVar();
				const swell = read(Swell, vec2(0.37, 0.71));
				const ripple = read(Ripple, vec2(0.59, 0.23));

				// The picture is drawn out along the river, so its slopes are flatter that way
				const slope = vec2(swell.x.mul(0.35).add(ripple.x.mul(0.45)), swell.y.mul(0.8).add(ripple.y.mul(0.9)));

				ripples.addAssign(along.mul(slope.x).add(across.mul(slope.y)).mul(weight));
				// Across only: with both, the streaks would lie askew to the river
				lights.addAssign(swell.y.mul(0.9).add(ripple.y.mul(0.75)).mul(weight));
				power.addAssign(weight.mul(weight));
			}
		}

		// Two patterns on top of each other are paler than one
		const even = power.max(0.01).sqrt().toVar();

		rough.assign(smoothstep(0.05, 0.22, steepness));

		ripples.divAssign(even);
		streaks.assign(lights.div(even).mul(Contrast).clamp(-1, 1));
		// White where it is steep, a few flecks where it is not, and a line where it rubs along the bank
		const white = smoothstep(0.1, 0.8, steepness).add(smoothstep(1.4, 0.1, shore).mul(0.12)).clamp(0, 1);
		const threshold = mix(0.92, 0.2, white).toVar();

		foam.assign(smoothstep(threshold, threshold.add(0.4), streaks).mul(0.8));
		ripples.mulAssign(mix(0.35, 0.6, rough).mul(mix(1, 0.4, smoothstep(0.1, 1.2, pixel))));
	});

	return {current, ripples, streaks, foam, rough};
}

/** Two pictures of waves that drift across each other: how steep the still water is */
function getStillWaves(picture: any, at: any, pixel: any, time: any): any {
	const waves = (size: number, x: number, z: number): any =>
		texture(picture, at.add(vec2(x, z).mul(time)).div(size)).xy.mul(2).sub(1);

	return waves(17, 0.5, 0.3).add(waves(6.3, 0.35, -0.45)).mul(mix(0.5, 0.15, smoothstep(0.05, 0.6, pixel))).toVar();
}

const getSilt = (at: any, time: any): any =>
	groundNoise(at.div(29).add(time.mul(0.01))).mul(0.6).add(groundNoise(at.div(9).add(30)).mul(0.4)).toVar();
const getDeepColor = (silt: any): any => mix(vec3(0.21, 0.262, 0.205), vec3(0.268, 0.302, 0.225), smoothstep(0.25, 0.75, silt));

/** `getWaterSurface` far from any shore, where nothing flows: goes on without a seam where that ends */
export function getOpenSea(picture: any, at: any, time: any, strength: any): {color: any; roughness: any; normal: any} {
	const slope = getStillWaves(picture, at, fwidth(at).length().toVar(), time).mul(strength);

	return {color: getDeepColor(getSilt(at, time)), roughness: float(0.12), normal: vec3(slope.x, 1.6, slope.y).normalize()};
}

/**
 * All water of the map: color and still ripples of water.glsl of the old engine, the current of a river, and its bank (#1085).
 * `isSea` (0 or 1): the sea has its coast of its own (#780), no bank is drawn there
 */
export function getWaterSurface(
	picture: any, at: any, distance: any, time: any, strength: any, bank: WaterBank, isSea: any, up: any
): {color: any; roughness: any; normal: any} {
	const shore = mix(bank.line, distance, isSea).toVar();
	const pixel = fwidth(at).length().toVar();
	const still = getStillWaves(picture, at, pixel, time);
	const running = getRunningWater(picture, at, shore, pixel, time);

	const isLand = shore.lessThan(0).toVar();

	Discard(isLand.and(isSea.greaterThan(0.5).or(bank.cover.lessThan(0.5))));

	const silt = getSilt(at, time);
	const depth = smoothstep(0, 9, shore.add(silt.sub(0.5).mul(3)));
	const color = mix(vec3(0.37, 0.36, 0.26), getDeepColor(silt), depth.sqrt()).mul(running.streaks.mul(running.current).mul(mix(0.12, 0.2, running.rough)).add(1));
	const slope = mix(still, running.ripples, running.current).mul(strength);
	const foam = running.foam.mul(running.current).toVar();

	return {
		color: select(isLand, bank.color, mix(color, vec3(0.66, 0.7, 0.68), foam)),
		// Not rougher where it is steep: the sun would spread over a whole bend, which then looks like paper
		roughness: select(isLand, bank.roughness, mix(0.12, 0.7, foam)),
		normal: select(isLand, up, vec3(slope.x, 1.6, slope.y).normalize())
	};
}
