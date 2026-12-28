import * as THREE from 'three/webgpu';
import {float, If, mix, renderGroup, smoothstep, uniform, vec2, vec3} from 'three/tsl';
import MathUtils from "~/lib/math/MathUtils";
import {groundNoise} from "~/app/three/groundNodes";
import {FujiBounds, FujiSummit} from "~/lib/tile-processing/vector/providers/fuji";
import {Tuning} from "~/lib/game/tuning";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

// Snow on the top of Mount Fuji (#694), and nowhere else: the mountains of Taiwan stay as they are

/** The part of Japan on the map and the summit. Mercator meters, x north, z east */
const [South, West] = toMeters(FujiBounds.south, FujiBounds.west);
const [North, East] = toMeters(FujiBounds.north, FujiBounds.east);
const [TopX, TopZ] = toMeters(FujiSummit.lat, FujiSummit.lon);
/** Mercator stretches the heights of the ground with the latitude */
const Stretch = MathUtils.getMercatorScaleFactor(FujiSummit.lat);
/** From farther away than this the mountain is not drawn. Mercator meters */
const Sight = 150000;

/** Gullies around the mountain that hold the snow, large and small: turns of the noise around the summit */
const Gullies = 11;
const Rills = 37;

function toMeters(lat: number, lon: number): [number, number] {
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return [x, y];
}

/** 1 near Mount Fuji. All of the snow is behind it, so elsewhere it costs one comparison */
const isNear = uniform(0).setGroup(renderGroup);
/** From the pivot */
const summit = uniform(new THREE.Vector2()).setGroup(renderGroup);
/** Middle of the ragged edge and half its height, in stretched meters */
const line = uniform(new THREE.Vector2(1e6, 1)).setGroup(renderGroup);

/** Share the already updated Fuji origin with distant ground shading; no new per-frame state. */
export const fujiRegion = (place: any): {near: any; offset: any} => ({near: isNear, offset: place.sub(summit)});

/** Whether snow lies on the ground there, for what would grow on it. Mercator meters, the height as `GroundHeights` has it */
export function isSnowy(x: number, z: number, height: number): boolean {
	return height > Tuning.fuji.snowLine * Stretch && x > South && x < North && z > West && z < East;
}

/**
 * @param place meters from the pivot
 * @param height stretched meters, as the ground is drawn
 * @param slope rise per meter
 * @param pixel meters one pixel covers
 * @returns how much of the ground is covered, and the color of the snow (sRGB)
 */
export function getSnow(place: any, height: any, slope: any, pixel: any): {amount: any; color: any} {
	const amount = float(0).toVar();
	const color = vec3(0).toVar();

	If(isNear.greaterThan(0).and(height.greaterThan(line.x.sub(line.y.mul(2)))), () => {
		const at = place.sub(summit).toVar();
		const inside = at.x.greaterThan(South - TopX).and(at.x.lessThan(North - TopX))
			.and(at.y.greaterThan(West - TopZ)).and(at.y.lessThan(East - TopZ));

		If(inside, () => {
			const away = at.length().max(1).toVar();
			const around = at.div(away).toVar();
			// Bent a little on the way down, so they are no spokes
			const bend = groundNoise(at.div(900)).sub(0.5).mul(0.12);
			const gully = groundNoise(around.add(bend).mul(Gullies)).sub(0.5);
			const rill = groundNoise(around.add(bend).mul(Rills).add(17)).sub(0.5).mul(smoothstep(25, 60, pixel).oneMinus());
			// Small patches, gone before they are smaller than a pixel
			const patch = groundNoise(at.div(55)).sub(0.5).mul(smoothstep(15, 45, pixel).oneMinus());
			const clump = groundNoise(at.div(7).add(31)).sub(0.5).mul(smoothstep(2, 6, pixel).oneMinus());
			const ragged = gully.mul(1.9).add(rill.mul(1.1)).add(patch.mul(0.5)).add(clump.mul(0.25));
			// 0 at the snow line, 1 at the upper end of the edge
			const up = height.sub(line.x).div(line.y).add(ragged);
			// Bare rock shows through where it is too steep for snow to lie
			const bare = smoothstep(0.95, 1.5, slope.length().add(patch.mul(0.4))).mul(0.75);

			amount.assign(smoothstep(-0.22, 0.22, up).mul(bare.oneMinus()));
			// Blown and packed: slightly blue and darker in the hollows
			color.assign(mix(vec3(0.74, 0.79, 0.87), vec3(0.89, 0.905, 0.925),
				groundNoise(vec2(at.x.div(23), at.y.div(41)).add(5)).mul(0.6).add(rill.add(0.5).mul(0.4))));
		});
	});

	return {amount, color};
}

/** Keeps the place of the mountain up to date */
export default function createSnow(context: ThreeContext): ThreePart {
	return {
		update(): void {
			const x = TopX - context.pivot.x;
			const z = TopZ - context.pivot.y;

			isNear.value = Math.hypot(x, z) < Sight ? 1 : 0;
			summit.value.set(x, z);
			line.value.set(Tuning.fuji.snowLine * Stretch, Tuning.fuji.snowEdge * Stretch);
		}
	};
}
