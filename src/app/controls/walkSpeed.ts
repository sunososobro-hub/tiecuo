// How fast the person moves on the street, in meters per second
import {CrouchSpeed} from "./crouch";

/** The same pace as on the sample street, src/street/street.js */
export const WalkSpeed = 3.2;
export const RunSpeed = 6.5;
/** Nobody runs backwards: stepping back is slower than walking */
export const BackSpeed = 2.2;
/** How fast the speed follows the keys or the thumb, 1/s */
const StartRate = 8;
/** Letting go stops quicker than setting off, or the person glides on as if on ice */
const StopRate = 16;

/** How fast the arrow keys turn, radians per second. Looking around on foot is quicker than turning in flight */
export function getKeyTurnSpeed(isWalking: boolean): number {
	return isWalking ? 2 : 0.8;
}

export function getWalkRate(forward: number, right: number): number {
	return forward === 0 && right === 0 ? StopRate : StartRate;
}

/** The inputs are how much the person wants to go ahead and to the right, negative for back and left */
export default function getWalkSpeed(forward: number, right: number, isRunning: boolean, isCrouching: boolean): number {
	if (isCrouching) {
		return CrouchSpeed;
	}

	// Mostly backwards: a sideways run with the thumb a little low stays a run
	if (-forward > Math.abs(right)) {
		return BackSpeed;
	}

	return isRunning ? RunSpeed : WalkSpeed;
}
