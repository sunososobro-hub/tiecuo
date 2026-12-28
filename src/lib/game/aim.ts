// Looking along the sights (#567). `share` goes from 0, the gun at the hip, to 1, the front sight on the target;
// everything else follows from it: the view, how fast one turns and walks, where the gun is, how far a round is off,
// the kick and the sway. Pure numbers: no drawing, no engine.
// 自己寫 aim: partmoor has nothing for guns; this file and autofire.ts are to become a part there. Its `createShake` is the
// whole camera's and is on already (three/bodycam.ts), so it is not repeated here.

import {Tuning} from "./tuning";

/** Close enough to an end to be there */
const Settled = 0.002;
/** What aiming leaves of the sway of steps, of the view's lift in a burst, of the kick back and of the extra scatter. 估 */
const SwayLeft = 0.2;
const ClimbLeft = 0.45;
const KickLeft = 0.45;
const BloomLeft = 0.3;
/** An upright phone has less height to give away */
const UprightShare = 1.085;
/** The breath moves the sights by so many radians, a little faster sideways than a figure of eight would. 估 */
const Breath = 0.0014;

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

export function stepAim(share: number, isWanted: boolean, seconds: number): number {
	const target = isWanted ? 1 : 0;
	const next = mix(share, target, 1 - Math.exp(-Tuning.game.aimRate * seconds));

	return Math.abs(next - target) < Settled ? target : next;
}

export interface Stance {
	isMoving?: boolean;
	isCrouching?: boolean;
	isHurt?: boolean;
}

/** Radians a round may be off: `heat` is how long the burst has gone on, 0 to 1 */
export function getAimSpread(share: number, heat: number, {isMoving, isCrouching}: Stance = {}): number {
	const steady = (isMoving ? 1.3 : 1) * (isCrouching ? 0.75 : 1);

	return (mix(Tuning.game.smgSpread, Tuning.game.aimSpread, share) + heat * Tuning.game.smgBloom * mix(1, BloomLeft, share)) * steady;
}

/** How many times nearer things look */
export const getAimZoom = (share: number, aspect: number): number => (
	1 / mix(1, Math.min(1, Tuning.game.aimFov * (aspect < 1 ? UprightShare : 1)), share)
);

/** Of the usual, how fast the mouse or the thumb turns, and how fast one walks */
export const getAimTurn = (share: number): number => mix(1, Tuning.game.aimTurn, share);
export const getAimWalk = (share: number): number => mix(1, Tuning.game.aimWalk, share);

export const getAimSway = (share: number): number => mix(1, SwayLeft, share);
export const getAimClimb = (share: number): number => mix(1, ClimbLeft, share);
export const getAimKick = (share: number): number => mix(1, KickLeft, share);

/** Where the breath has the sights, radians off the middle; half of it crouched, twice when hurt */
export function getBreathSway(time: number, share: number, {isCrouching, isHurt}: Stance = {}): {yaw: number; pitch: number} {
	const size = Breath * share * (isCrouching ? 0.5 : 1) * (isHurt ? 2 : 1);

	return {yaw: Math.sin(time * 0.9) * size, pitch: Math.sin(time * 1.7) * size * 0.7};
}

/** Height and distance along the gun, metres in its own space */
export interface Sights {
	rear: [number, number];
	front: [number, number];
}

/**
 * Where a gun has to be so that both its sights lie in the middle of the picture
 * @param distance from the eyes to the rear one, metres
 * @returns its origin seen from the eyes (y up, z towards the viewer), and how far it is tipped about x
 */
export function alignSights({rear, front}: Sights, distance: number): {y: number; z: number; tip: number} {
	const tip = -Math.atan2(front[0] - rear[0], front[1] - rear[1]);
	const [height, along] = rear;

	return {
		y: -(height * Math.cos(tip) + along * Math.sin(tip)),
		z: -distance - (height * Math.sin(tip) - along * Math.cos(tip)),
		tip
	};
}
