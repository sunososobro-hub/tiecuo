import {attribute, floor, fract, fwidth, If, mix, positionGeometry, select, smoothstep, varying, vec2, vec3} from 'three/tsl';
import {groundHash, groundNoise} from './groundNodes';
import {ArcadeDepth, HouseGroundFloor, HouseWidth} from '~/lib/tile-processing/tile3d/taiwan/houseRecipes';

/** Paint on the bare concrete of shell_plain. One colour per lot, from grey cement to faded waterproof red. */
function paint(seed: any): any {
	return select(seed.lessThan(0.3), vec3(1),
		select(seed.lessThan(0.55), vec3(1.12, 1.065, 0.96),
			select(seed.lessThan(0.75), vec3(1.19, 1.18, 1.14),
				select(seed.lessThan(0.9), vec3(0.85, 0.91, 0.9), vec3(1, 0.75, 0.66)))));
}

/** Townhouse local metres (depth, height), continuous across storeys. Only the two exposed sides, never the arcade. */
export function paintSideWall(color: any, wall: any, seed: any, strength: any): void {
	const nx = attribute('normal', 'vec3').x;
	// The concrete panels sit 35 mm behind the posts. Ignore inward faces and the sides of window fittings.
	const face = varying(select(positionGeometry.x.mul(nx).greaterThan(HouseWidth / 2 - 0.05), nx, 0));
	const side = face.abs().greaterThan(0.9).and(wall.y.greaterThanEqual(HouseGroundFloor).or(wall.x.lessThanEqual(-ArcadeDepth)));
	const pixel = fwidth(wall).length().toVar();

	If(side, () => {
		const tint = paint(seed).mul(mix(0.94, 1.06, fract(seed.mul(43)))).toVar();

		// At a distance only the paint remains. Fade the small flakes and threads before they shimmer.
		If(pixel.lessThan(0.35).and(strength.greaterThan(0)), () => {
			const offset = floor(seed.mul(vec2(911, 577))).add(vec2(face.mul(37), 0));
			const at = wall.add(offset).toVar();
			const fine = smoothstep(0.025, 0.12, pixel).oneMinus().toVar();
			const damp = groundNoise(at.div(vec2(3.3, 4.5))).toVar();
			const cloud = groundNoise(at.div(1.5).add(31)).toVar();
			const thread = groundNoise(at.mul(vec2(5.5, 0.24))).mul(0.65)
				.add(mix(0.5, groundNoise(at.mul(vec2(17, 0.5)).add(9)), fine).mul(0.35));
			const streak = smoothstep(0.54, 0.84, thread).mul(smoothstep(0.28, 0.78, damp));
			const spots = groundNoise(at.div(0.32).add(12)).toVar();
			const grain = mix(0.5, groundNoise(at.div(0.065).add(63)), fine).toVar();
			const rise = cloud.mul(0.65).add(spots.mul(0.35)).sub(0.5);
			const foot = smoothstep(0, 0.95, wall.y.add(rise).add(grain.sub(0.5).mul(0.25))).oneMinus();
			const flake = cloud.mul(0.58).add(spots.mul(0.27)).add(grain.mul(0.15)).toVar();
			const hold = mix(0.59, 0.76, groundHash(vec2(seed.mul(7919), 8))).toVar();
			const bare = smoothstep(hold, hold.add(0.035), flake).toVar();
			const rim = smoothstep(hold.sub(0.018), hold, flake).mul(bare.oneMinus()).mul(fine);
			const worn = mix(tint, vec3(0.78, 0.76, 0.72), bare).mul(rim.mul(0.14).add(1)).toVar();

			worn.mulAssign(grain.sub(0.5).mul(0.17).add(rise.mul(0.13)).add(1));
			worn.mulAssign(mix(vec3(1), vec3(0.54, 0.56, 0.51), streak));
			worn.mulAssign(mix(vec3(1), vec3(0.75, 0.77, 0.7), smoothstep(0.5, 0.85, damp)));
			worn.mulAssign(mix(vec3(1), vec3(0.68, 0.65, 0.6), foot));
			const amount = smoothstep(0.09, 0.35, pixel).oneMinus().mul(strength);

			tint.assign(mix(tint, worn, amount).max(0));
		});

		color.rgb.mulAssign(tint);
	});
}
