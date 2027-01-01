import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {If, mix, renderGroup, uniform, vec3} from 'three/tsl';
import {createImprint, Imprint, IMPRINT_SURFACES} from '../../../../partmoor/imprint/imprint.js';
import type {GroundMarks, SnowedGround} from "~/app/three/snow";
import type {MarkedKind} from "./markedLand";
import config from "~/resources/config.json";

// What feet and tyres leave in snow and sand (#1337): partmoor's `imprint` and what this game makes of it in the materials of the ground.
// Fetched once there is snow or sand near by, see three/groundMarks.ts

const {surfaces, looks} = config.groundMarks;

export interface ImprintKit extends GroundMarks {
	imprint: Imprint;
	/** What the shaders ask before anything else: nothing is pressed anywhere */
	live: any;
}

export default function createImprintKit(quality: 'high' | 'low'): ImprintKit {
	const imprint = createImprint(THREE, TSL, {
		quality, surfaces: {snow: {...IMPRINT_SURFACES.snow, ...surfaces.snow}, sand: {...IMPRINT_SURFACES.sand, ...surfaces.sand}}
	});
	const live = uniform(0).setGroup(renderGroup);

	return {
		imprint, live,
		lay(kind: MarkedKind, on: SnowedGround, place: any, pixel: any, share: any): void {
			const {packed, pit} = looks[kind];

			If(live.greaterThan(0.5).and(share.greaterThan(0.02)), () => {
				const mark = imprint.read(place, {pixel, normal: on.normal});
				// The land is far too coarse to have the hole itself: it is the shade in it that is seen
				const hollow = imprint.hollow(place).mul(share);

				on.normal.assign(mix(on.normal, mark.normal, share).normalize());
				on.color.mulAssign(mix(vec3(1), vec3(...packed as [number, number, number]), mark.packed.mul(share)));
				on.color.mulAssign(mix(vec3(1), vec3(...pit as [number, number, number]), hollow));
			});
		}
	};
}
