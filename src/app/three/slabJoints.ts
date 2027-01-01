import {float, fract, max, smoothstep} from 'three/tsl';
import {SlabJoint} from "~/app/three/grassLand";

/** Meters between the joints `groundYard` of partmoor draws */
const YardJoint = 3.6;

/** Share of a joint at this place, as wide and as soon gone as those of `groundYard` */
function getJoint(at: any, size: number, pixel: any): any {
	const across = fract(at.div(size)).sub(0.5).abs().mul(size);

	return smoothstep(0.01, max(pixel, 0.025).add(0.01), float(size / 2).sub(max(across.x, across.y))).oneMinus()
		.mul(smoothstep(0.04, 0.25, pixel).oneMinus());
}

/**
 * The joints missing between those of `groundYard`, whose slabs are too large before a house (SlabJoint). Multiplies the color.
 * Goes away once `groundYard` can be told the size
 */
export function getFinerJoints(at: any, pixel: any): any {
	return getJoint(at, SlabJoint, pixel).mul(getJoint(at, YardJoint, pixel).oneMinus()).mul(0.4).oneMinus();
}
