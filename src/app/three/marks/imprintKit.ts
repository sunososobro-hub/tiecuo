import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {float, If, mix, renderGroup, uniform, vec3} from 'three/tsl';
import {createImprint, Imprint, IMPRINT_SURFACES} from '../../../../partmoor/imprint/imprint.js';
import type {GroundMarks, SnowedGround} from "~/app/three/snow";
import type {MarkedKind} from "./markedLand";
import config from "~/resources/config.json";

// What feet and tyres leave in snow and sand (#1337): partmoor's `imprint` and what this game makes of it in the materials of the ground.
// Fetched once there is snow or sand near by, see three/groundMarks.ts

const {pictures, surfaces, looks} = config.groundMarks;

export interface ImprintKit extends GroundMarks {
	imprint: Imprint;
	/** What the shaders ask before anything else: nothing is pressed anywhere */
	live: any;
}

/** @param sun points to it */
export default function createImprintKit(quality: 'high' | 'low', sun: any): ImprintKit {
	const imprint = createImprint(THREE, TSL, {
		...pictures[quality], surfaces: {snow: {...IMPRINT_SURFACES.snow, ...surfaces.snow}, sand: {...IMPRINT_SURFACES.sand, ...surfaces.sand}}
	});
	const live = uniform(0).setGroup(renderGroup);

	return {
		imprint, live,
		getPressed(place: any, pixel: any, up: any, share: any): any {
			const packed = float(0).toVar();

			If(live.greaterThan(0.5).and(share.greaterThan(0.02)), () => {
				packed.assign(imprint.read(place, {pixel, normal: up}).packed.mul(share));
			});

			return packed;
		},
		lay(kind: MarkedKind, on: SnowedGround, place: any, pixel: any, share: any): void {
			const {packed, pit, wall, rim, relief} = looks[kind];

			If(live.greaterThan(0.5).and(share.greaterThan(0.02)), () => {
				const mark = imprint.read(place, {pixel, normal: on.normal});
				const hollow = imprint.hollow(place);
				const slope = mark.slope.toVar();
				// Days are mostly overcast here, and light from all sides shows no holes. What little of the sky their walls see, the loose ridge
				// beside them, and the brighter side of the sky make the shape
				const shade = slope.length().min(1).mul(wall).oneMinus().mul(mark.height.max(0).mul(rim).add(1))
					.mul(slope.dot(sun.xz).mul(relief).clamp(-0.4, 0.3).oneMinus());

				on.normal.assign(mix(on.normal, mark.normal, share).normalize());
				on.color.mulAssign(mix(vec3(1), vec3(...packed as [number, number, number]), mark.packed.mul(share)));
				on.color.mulAssign(mix(vec3(1), vec3(...pit as [number, number, number]), hollow.mul(share)));
				on.color.mulAssign(mix(1, shade, share));
			});
		}
	};
}
