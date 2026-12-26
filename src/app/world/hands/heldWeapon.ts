import Mat4 from "~/lib/math/Mat4";
import {ArmKind} from "~/lib/game/arms";

// What the right hand holds: the files and numbers of `HELD` in src/street/people.js

const Weapons = 'styles/modern/lowpoly/weapons/';
/** From the middle of the hand model to the fist */
const Fist = [0, -0.02, -0.1];
/** Tipped forward at rest, and further in a blow, radians */
const Turn = -1.05;
const Chop = 0.9;

export const HeldFiles: Record<ArmKind, {file: string; grip: number[]}> = {
	knife: {file: `${Weapons}cleaver.glb`, grip: [0, 0.055, 0]},
	bat: {file: 'styles/modern/lowpoly/sports_gear/bat.glb', grip: [0, 0.06, 0]},
	tool: {file: `${Weapons}stick.glb`, grip: [0, 0.11, 0]}
};

/** From the weapon to the eyes, `hand` being that of the right hand */
export function getHeldMatrix(hand: Mat4, kind: ArmKind, jab: number): Mat4 {
	const [gx, gy, gz] = HeldFiles[kind].grip;
	let matrix = Mat4.translate(hand, Fist[0], Fist[1], Fist[2]);
	matrix = Mat4.xRotate(matrix, Turn - jab * Chop);

	return Mat4.translate(matrix, -gx, -gy, -gz);
}
