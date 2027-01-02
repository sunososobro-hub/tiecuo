import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import '../../../partmoor/water.js';
import {isPhone} from "~/app/three/engineChoice";

// Foam round what stands in the water, and the bank mirrored in it (#1121). Both are partmoor's (`clearWaterNodes`, partmoor#129);
// here is only who gets them. They read what the picture holds before the water comes: houses, trees, bridges and the land have an
// earlier `renderOrder`, so the water needs not be transparent for it, and roads still lie over it as before.

export interface WaterExtras {
	foam: boolean;
	mirror: boolean;
	/** White water down a hill as threads that run with it, more in the middle and along the banks (#1508). Without it: spread evenly */
	rapids: boolean;
}

/** Meters one thread of white water is wide */
const ThreadWidth = 0.4;
/** Of partmoor's `clearWaterNodes`. The slope comes as its square root, see mapmoor's `flowBuffer`: from 6 % on, full at 52 % */
const Rapids = {rapids: 1, rapidSlopes: [0.24, 0.72]};

/** Reads of the depth for the mirrored bank, by picture quality from the best to the lightest. None: only the sky, as on phones */
export const MirrorSteps = [16, 8, 0, 0];
/** Asked for in the address it is there at any quality: to measure it on a phone */
const LeastAsked = 8;

/** Not on phones until a real one has been measured. `?foam=1`, `?mirror=1`, `?rapids=1` ask for one of them, 0 takes it away */
export function chooseExtras(search: string, phone: boolean): WaterExtras {
	const asked = new URLSearchParams(search);
	const isOn = (name: string): boolean => asked.has(name) ? asked.get(name) !== '0' : !phone;

	return {foam: isOn('foam'), mirror: isOn('mirror'), rapids: isOn('rapids')};
}

/** Only for water that runs down the land: three reads of the picture of ripples more. `deeper`: a node, by how much the way to the bank is stretched */
export const getRapids = (deeper: any): object => chooseExtras(location.search, isPhone()).rapids ?
	{...Rapids, rapidWidth: deeper.mul(ThreadWidth)} : {};

export function getMirrorSteps(quality: number, search: string): number {
	const steps = MirrorSteps[quality] ?? 0;

	return new URLSearchParams(search).get('mirror') === '1' ? Math.max(steps, LeastAsked) : steps;
}

const steps = TSL.uniform(MirrorSteps[0], 'int');
let renderer: any = null;
let extras: {input: object; look: object};

/** Before the first shader of the water is built */
export function setWaterRenderer(value: any): void {
	renderer = value;
}

/** @param quality 0 is the best picture. No new shaders */
export function setWaterQuality(quality: number): void {
	steps.value = getMirrorSteps(quality, location.search);
}

/** What `clearWaterNodes(TSL).surface` gets besides, the same for all water: each pair of copies would cost anew */
export function getWaterExtras(nodes: ReturnType<typeof Partmoor.clearWaterNodes>): {input: object; look: object} {
	if (!extras) {
		const {foam, mirror} = chooseExtras(location.search, isPhone());

		if (!renderer || (!foam && !mirror)) {
			return {input: {}, look: {}};
		}

		const {depth, behind} = nodes.drawnBefore(THREE, renderer);

		// a plain 0 leaves the code out of the shader
		extras = {
			input: {depth, ...(mirror && {behind})},
			look: {contact: foam ? 1 : 0, steps: mirror ? steps : 0}
		};
	}

	return extras;
}
