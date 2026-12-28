import {float, If, mix, smoothstep, vec2, vec3} from 'three/tsl';
import {groundNoise} from './groundNodes';
import {fujiRegion} from './snow';
import {AlpineBounds, AlpineDistance, AlpineFrom, AlpineFull, AlpinePatch, AlpineRagged, AlpineSlope} from './fujiGroundRules';

/** Forest gives way to dark volcanic gravel and exposed lava, only on distant Fuji terrain.
 * Uses the existing soil brightness, elevation and slope; no new texture or pass.
 */
export function getFujiGround(place: any, height: any, slope: any, distance: any, usage: any, coarse: any): {amount: any; color: any} {
	const amount = float(0).toVar();
	const color = vec3(0).toVar();
	const {near, offset} = fujiRegion(place);

	If(near.greaterThan(0).and(height.greaterThan(AlpineFrom - 1.5 * AlpineRagged))
		.and(distance.greaterThan(AlpineDistance[0])).and(usage.lessThan(0.12)), () => {
		const at = offset.toVar();
		If(at.x.greaterThan(AlpineBounds.south).and(at.x.lessThan(AlpineBounds.north))
			.and(at.y.greaterThan(AlpineBounds.west)).and(at.y.lessThan(AlpineBounds.east)), () => {
			const patch = groundNoise(at.div(vec2(...AlpinePatch)).add(17)).toVar();
			const exposed = smoothstep(...AlpineSlope, slope).toVar();
			const ragged = height.add(patch.sub(0.5).mul(AlpineRagged)).add(exposed.mul(AlpineRagged));
			amount.assign(smoothstep(AlpineFrom, AlpineFull, ragged).mul(smoothstep(...AlpineDistance, distance))
				.mul(smoothstep(0.01, 0.12, usage).oneMinus()));
			// Rough gray lava on ridges; reddish-brown scoria in the gentler gullies.
			const ash = mix(vec3(0.29, 0.235, 0.195), vec3(0.40, 0.355, 0.315), patch);
			const lava = mix(vec3(0.24, 0.235, 0.23), vec3(0.37, 0.355, 0.33), patch);
			color.assign(mix(ash, lava, exposed).mul(mix(1, coarse.clamp(0.72, 1.28), 0.48)));
		});
	});

	return {amount, color};
}
