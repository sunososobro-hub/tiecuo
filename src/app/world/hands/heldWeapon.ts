import Mat4 from "~/lib/math/Mat4";
import {ArmKind} from "~/lib/game/arms";
import {isGun} from "~/lib/game/fight";
import {alignSights, getAimKick, Sights} from "~/lib/game/aim";
import {GunKind} from "~/lib/game/guns";
import getReloadMove from "./reloadMoves";

// How the hands close around what they hold, and move with it: strokes of a blade or a bat, the kick of a gun (#37).
// The hands are four models of the same hand (meshmoor, tools/cruise/hand_grips.py): open, closed, a finger on a trigger, under a barrel.

/** Which of the hand models */
export type HandShape = 'open' | 'grip' | 'trigger' | 'support';

const Hands = 'styles/modern/realistic/characters/hands_glove_work';
export const HandFiles: Record<HandShape, string> = {
	open: `${Hands}.glb`, grip: `${Hands}_grip.glb`, trigger: `${Hands}_trigger.glb`, support: `${Hands}_support.glb`
};

type Vector = [number, number, number];
/** Where, and turned how far about x, then y, then z of the eyes: metres and radians */
interface Pose {
	at: Vector;
	turn: Vector;
}

interface HeldWeapon {
	file: string;
	/** The middle of the fist, in the weapon's own metres */
	grip: Vector;
	/** How shiny: 0 a mirror, 1 chalk */
	roughness: number;
	/** The muzzle, for the flash */
	muzzle?: Vector;
	/** Where the empty cases come out */
	port?: Vector;
	/** For a gun that is aimed: the dot in its window and the tip of the front post, height and distance along it */
	sights?: Sights;
	/** The magazine is the part of the model wholly inside this box: it comes out while being changed (#588) */
	magazine?: {min: Vector; max: Vector};
}

const Weapons = 'styles/modern/lowpoly/weapons/';
const Guns = 'styles/modern/realistic/weapons/';

export const HeldFiles: Record<ArmKind, HeldWeapon> = {
	billhook: {file: 'styles/taiwan/realistic/weapons/billhook.glb', grip: [0, 0.075, 0], roughness: 0.55},
	knife: {file: `${Weapons}cleaver.glb`, grip: [0, 0.055, 0], roughness: 0.45},
	bat: {file: 'styles/modern/lowpoly/sports_gear/bat.glb', grip: [0, 0.09, 0], roughness: 0.6},
	tool: {file: `${Weapons}stick.glb`, grip: [0, 0.11, 0], roughness: 0.8},
	pistol: {file: `${Guns}service_pistol.glb`, grip: [0, 0, 0], roughness: 0.42, muzzle: [0, 0.0605, 0.15]},
	rifle: {file: `${Guns}service_rifle.glb`, grip: [0, 0, 0], roughness: 0.42, muzzle: [0, 0.078, 0.58]},
	worn_pistol: {file: `${Guns}worn_pistol.glb`, grip: [0, 0, 0], roughness: 0.42, muzzle: [0, 0.0605, 0.158]},
	worn_carbine: {file: `${Guns}worn_carbine.glb`, grip: [0, 0, 0], roughness: 0.42, muzzle: [0, 0.078, 0.568]},
	// stands in until the submachine gun has a model of its own (#571): then only this file and these numbers change
	smg: {file: `${Guns}worn_carbine.glb`, grip: [0, 0, 0], roughness: 0.42, muzzle: [0, 0.078, 0.568], port: [-0.02, 0.085, 0.06],
		magazine: {min: [-0.0135, -0.14, 0.045], max: [0.0135, 0.012, 0.145]},
		sights: {rear: [0.1285, 0.03], front: [0.1405, 0.41]}}
};

/** The middle of a closed fist, from the wrist */
const Fist: Vector = [0, -0.038, -0.088];

/** A blade or a bat: the hand at rest, drawn back, at the end of the stroke */
interface Stroke {
	rest: Pose;
	back: Pose;
	through: Pose;
	/** How far the weapon tips forward in the fist at each of them, radians */
	lean: Vector;
	/** Seconds from the press to being back at rest */
	seconds: number;
}

// The arm always comes from below: the model of it ends at the elbow, which must stay out of sight
const Chop: Stroke = {
	rest: {at: [0.21, -0.2, -0.46], turn: [0.3, 0.28, 0.12]},
	back: {at: [0.22, -0.05, -0.4], turn: [0.95, 0.1, -0.2]},
	through: {at: [0.05, -0.2, -0.62], turn: [0.05, 0.42, 0.5]},
	lean: [0.35, 0, 1.15],
	seconds: 0.42
};
const Strokes: Record<'billhook' | 'knife' | 'bat' | 'tool', Stroke> = {
	billhook: Chop,
	knife: Chop,
	bat: {
		rest: {at: [0.24, -0.23, -0.46], turn: [0.25, 0.25, 0.28]},
		back: {at: [0.27, -0.08, -0.4], turn: [0.8, -0.1, -0.55]},
		through: {at: [-0.04, -0.2, -0.6], turn: [0.1, 0.6, 1.0]},
		lean: [0.3, -0.1, 1.05],
		seconds: 0.62
	},
	tool: {
		rest: {at: [0.24, -0.23, -0.46], turn: [0.25, 0.25, 0.28]},
		back: {at: [0.26, -0.06, -0.4], turn: [0.9, 0, -0.35]},
		through: {at: [0.02, -0.21, -0.62], turn: [0.05, 0.45, 0.65]},
		lean: [0.35, 0, 1.15],
		seconds: 0.52
	}
};
/** Share of a stroke that goes into drawing back, and into the blow itself; the rest brings the hand home */
const DrawShare = 0.16;
const BlowShare = 0.24;

/** A gun: where its grip is held, how hard it kicks */
type Hold = {rest: Pose; kick: number; rise: number; seconds: number};
const PistolHold: Hold = {rest: {at: [0.095, -0.145, -0.43], turn: [0.03, 0.07, 0]}, kick: 0.045, rise: 0.2, seconds: 0.32};
const RifleHold: Hold = {rest: {at: [0.1, -0.17, -0.25], turn: [0.02, 0.045, 0]}, kick: 0.05, rise: 0.06, seconds: 0.45};
/** Small kicks, one after the other: each is over when the next round leaves (1 / smgRate) */
const BurstHold: Hold = {rest: RifleHold.rest, kick: 0.022, rise: 0.022, seconds: 0.13};
const Holds: Record<GunKind, Hold> = {pistol: PistolHold, rifle: RifleHold, worn_pistol: PistolHold, worn_carbine: RifleHold, smg: BurstHold};
/** From the eyes to the rear sight of an aimed gun, metres: any farther and the end of the stock comes into view. 估 */
const SightDistance = 0.3;
const FlashSeconds = 0.07;

export interface HeldPose {
	weapon: Mat4;
	right: {matrix: Mat4; shape: HandShape};
	left: {matrix: Mat4; shape: HandShape} | null;
	/** 0 to 1 */
	flash: number;
	muzzle: Mat4 | null;
	/** Where the empty cases come out, for a gun that shows them */
	port?: Mat4;
	/** The magazine, for a gun that shows it; null while there is none to be seen */
	magazine?: Mat4 | null;
}

const place = ({at, turn}: Pose): Mat4 => (
	Mat4.zRotate(Mat4.yRotate(Mat4.xRotate(Mat4.translation(...at), turn[0]), turn[1]), turn[2])
);
const mix = (a: Pose, b: Pose, k: number): Pose => {
	const blend = (from: Vector, to: Vector): Vector => <Vector>from.map((v, i) => v + (to[i] - v) * k);

	return {at: blend(a.at, b.at), turn: blend(a.turn, b.turn)};
};
const ease = (t: number): number => t * t * (3 - 2 * t);

/** The columns are where x, y and z of the one go in the other */
const basis = (x: Vector, y: Vector, z: Vector): Mat4 => new Mat4(new Float64Array([...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1]));
/** From a weapon to the fist around it: up is towards the thumb, forward away from the arm */
const InFist = basis([0, -1, 0], [-1, 0, 0], [0, 0, -1]);
/** Standing up in the right hand: the thumb on top, the palm to the left */
const Upright = Mat4.zRotation(-Math.PI / 2);
/** From a gun to the eyes: it points away */
const Away = Mat4.yRotation(Math.PI);

/** @param t 0 at the press, 1 at rest again */
function stroke({rest, back, through, lean}: Stroke, t: number): {pose: Pose; lean: number} {
	const between = (from: Pose, to: Pose, a: number, b: number, k: number): {pose: Pose; lean: number} => (
		{pose: mix(from, to, k), lean: a + (b - a) * k}
	);

	if (t < DrawShare) {
		return between(rest, back, lean[0], lean[1], ease(t / DrawShare));
	}

	if (t < DrawShare + BlowShare) {
		// slow at first, fastest where it lands
		return between(back, through, lean[1], lean[2], ((t - DrawShare) / BlowShare) ** 2);
	}

	return between(through, rest, lean[2], lean[0], ease((t - DrawShare - BlowShare) / (1 - DrawShare - BlowShare)));
}

/** How long a stroke or a kick is seen, seconds */
export const getStrokeSeconds = (kind: ArmKind): number => isGun(kind) ? Holds[kind].seconds : Strokes[<'knife'>kind].seconds;

/**
 * @param since seconds since the press, Infinity at rest
 * @param sway what the steps add
 * @param aspect width of the screen by its height: an upright phone is a narrow slit
 * @param aim 0 at the hip, 1 along the sights
 * @param reload how far a change of magazine has got, 0 to 1; null when there is none
 */
export default function getHeldPose(kind: ArmKind, since: number, sway: Vector, aspect: number, aim: number = 0, reload: number | null = null): HeldPose {
	const t = Math.min(1, since / getStrokeSeconds(kind));
	const narrow = Math.min(1, 0.35 + 0.5 * aspect);
	const shift = ({at: [x, y, z], turn}: Pose): Pose => ({at: [x * narrow + sway[0], y + sway[1], z + sway[2]], turn});

	if (isGun(kind)) {
		const gun = Holds[kind];
		const kick = gun.kick * getAimKick(aim), rise = gun.rise * getAimKick(aim);
		// back at once, and home again
		const back = t < 0.12 ? t / 0.12 : 1 - ease((t - 0.12) / 0.88);
		const {sights} = HeldFiles[kind];
		const hip = shift(gun.rest);
		const {y, z, tip} = sights ? alignSights(sights, SightDistance) : {y: 0, z: 0, tip: 0};
		const {at, turn} = sights && aim > 0 ? mix(hip, {at: [sway[0], y + sway[1], z + sway[2]], turn: [tip, 0, 0]}, aim) : hip;
		// turned over and brought in, so that the hand at the magazine is seen
		const move = reload === null || !HeldFiles[kind].magazine ? null : getReloadMove(reload);
		const over = move?.tilt ?? 0;
		const jolt = (move?.rack ?? 0) * 0.02;
		const weapon = Mat4.multiply(place({
			at: [at[0] - over * 0.05 * narrow, at[1] + back * rise * 0.06 + over * 0.035, at[2] + back * kick - over * 0.13 + jolt],
			turn: [turn[0] + back * rise + over * 0.22, turn[1] + over * 0.25, turn[2] + over * 0.55]
		}), Away);
		const hold = (on: Vector, turned: Mat4): Mat4 => (
			Mat4.translate(Mat4.multiply(Mat4.translate(weapon, ...on), turned), -Fist[0], -Fist[1], -Fist[2])
		);
		const right = hold([0, -0.008, 0], Mat4.multiply(Mat4.xRotation(-0.1), Mat4.inverse(InFist)));
		const isShort = kind === 'pistol' || kind === 'worn_pistol';
		const left = move ?
			hold(move.hand, basis([0, 1, 0], [1, 0, 0], [0, 0, -1])) :
			isShort ?
			// around the fingers of the other hand
			hold([0.03, -0.014, 0.026], Mat4.multiply(Mat4.multiply(Mat4.yRotation(-0.5), Mat4.xRotation(-0.25)), basis([0, 1, 0], [1, 0, 0], [0, 0, -1]))) :
			kind === 'worn_carbine' || kind === 'smg' ?
				// around the upright grip under the front
				hold([0, 0.005, 0.261], basis([0, 1, 0], [1, 0, 0], [0, 0, -1])) :
				// under the front, thumb along it
				hold([0, 0.067, 0.25], Mat4.multiply(Mat4.multiply(Mat4.zRotation(-0.75), Mat4.yRotation(-0.5)), basis([0, 0, 1], [0, -1, 0], [1, 0, 0])));

		return {
			weapon, right: {matrix: right, shape: 'trigger'}, left: {matrix: left, shape: kind === 'rifle' ? 'support' : 'grip'},
			flash: since < FlashSeconds ? 1 - since / FlashSeconds : 0,
			muzzle: Mat4.translate(weapon, ...HeldFiles[kind].muzzle),
			...(HeldFiles[kind].magazine ? {magazine: move && !move.magazine ? null : Mat4.translate(weapon, ...(move?.magazine ?? [0, 0, 0]))} : {}),
			...(HeldFiles[kind].port ? {port: Mat4.translate(weapon, ...HeldFiles[kind].port)} : {})
		};
	}

	const {pose, lean} = stroke(Strokes[<'knife'>kind], t);
	const right = Mat4.multiply(place(shift(pose)), Upright);
	const [gx, gy, gz] = HeldFiles[kind].grip;
	const weapon = Mat4.translate(Mat4.xRotate(Mat4.multiply(Mat4.translate(right, ...Fist), InFist), lean), -gx, -gy, -gz);

	return {weapon, right: {matrix: right, shape: 'grip'}, left: null, flash: 0, muzzle: null};
}
