import Mat4 from "~/lib/math/Mat4";
import getReloadMove, {getRest, Point} from "../hands/reloadMoves";

// The body seen from behind holds a gun (#592): the motion moves the legs and the chest as ever, then both arms are
// bent anew, so that the hands are on the gun wherever it points. Numbers in, numbers out: it can move to partmoor.
// 自己寫 holdGun：partmoor 的 motion 只有整段動作，還沒有「手抓住某一點」；這裡寫不進共用倉庫。

export interface GunPose {
	/** Where the body faces, as atan2(dx, dz) */
	turn: number;
	/** Where the gun points: atan2(dx, dz), and radians downwards */
	yaw: number;
	pitch: number;
	/** 0 carried low, 1 at the shoulder */
	raise: number;
	/** 0 to 1 at the moment a round leaves */
	kick: number;
	/** How far a magazine change has got, null when there is none */
	reload: number | null;
	/** Held in one hand's reach: the other goes to the same grip */
	isShort: boolean;
	/** Fed from a belt in a box on its side */
	isBelt?: boolean;
}

export interface GunInHands {
	/** From the gun's own metres to the map */
	weapon: Mat4;
	/** The same for the magazine, null while there is none to be seen */
	magazine: Mat4 | null;
}

interface Body {
	count: number;
	parent: number[];
	at: Float32Array;
	arms: number[];
	elbows: number[];
	hands: number[];
}

interface Man {
	x: number;
	y: number;
	z: number;
	/** Map units per metre */
	scale: number;
	bones: Float32Array;
	body: object;
}

const add = (a: Point, b: Point, k: number = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Point, b: Point): Point => add(a, b, -1);
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Point): number => Math.hypot(...a);
const unit = (a: Point): Point => add([0, 0, 0], a, 1 / (size(a) || 1));
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Where a bone's joint is now, from the feet */
function joint({bones}: Man, {at}: Body, bone: number): Point {
	const x = at[bone * 3], y = at[bone * 3 + 1], z = at[bone * 3 + 2];

	return <Point>[0, 4, 8].map(row => {
		const i = bone * 12 + row;

		return bones[i] * x + bones[i + 1] * y + bones[i + 2] * z + bones[i + 3];
	});
}

const isUnder = ({parent}: Body, bone: number, top: number): boolean => {
	for (let i = bone; i >= 0; i = parent[i]) {
		if (i === top) {
			return true;
		}
	}

	return false;
};

/** Turns a limb and all that hangs on it about a point, so that the direction `from` becomes `to` */
function swingLimb(man: Man, body: Body, top: number, about: Point, from: Point, to: Point): void {
	const a = unit(from), b = unit(to);
	const axis = cross(a, b);
	const cos = dot(a, b);

	if (cos < -0.999) {
		return;
	}

	const turn = (v: Point): Point => add(add(add([0, 0, 0], v, cos), cross(axis, v)), axis, dot(axis, v) / (1 + cos));
	const move = sub(about, turn(about));
	const {bones} = man;

	for (let bone = 0; bone < body.count; bone++) {
		if (!isUnder(body, bone, top)) {
			continue;
		}

		const o = bone * 12;

		for (let column = 0; column < 4; column++) {
			const turned = turn([bones[o + column], bones[o + 4 + column], bones[o + 8 + column]]);
			const shift = column === 3 ? move : [0, 0, 0];

			for (let row = 0; row < 3; row++) {
				bones[o + row * 4 + column] = turned[row] + shift[row];
			}
		}
	}
}

/** Bends one arm so that the hand lands on `target`, or as near as it reaches; the elbow goes towards `pole` */
function reach(man: Man, body: Body, arm: number, target: Point, pole: Point): void {
	const top = body.arms[arm], elbow = body.elbows[arm], hand = body.hands[arm];
	const shoulder = joint(man, body, top);
	const bend = joint(man, body, elbow);
	const upper = size(sub(bend, shoulder));
	const lower = size(sub(joint(man, body, hand), bend));
	const line = sub(target, shoulder);
	const distance = Math.min(size(line), (upper + lower) * 0.999);
	const along = unit(line);
	const out = unit(add(pole, along, -dot(pole, along)));
	const near = (distance * distance + upper * upper - lower * lower) / (2 * distance || 1);
	const knee = add(add(shoulder, along, near), out, Math.sqrt(Math.max(0, upper * upper - near * near)));

	swingLimb(man, body, top, shoulder, sub(bend, shoulder), sub(knee, shoulder));

	const placed = joint(man, body, elbow);

	swingLimb(man, body, elbow, placed, sub(joint(man, body, hand), placed), sub(add(shoulder, along, distance), placed));
}

/** Writes the arms into the bones of this frame and says where the gun is */
export default function holdGun(man: Man, pose: GunPose): GunInHands {
	const body = <Body>man.body;
	const {scale} = man;
	const {turn, yaw, pitch, raise, kick, reload, isShort, isBelt = false} = pose;
	const ahead: Point = [Math.sin(turn), 0, Math.cos(turn)];
	const right: Point = [-Math.cos(turn), 0, Math.sin(turn)];
	const up: Point = [0, 1, 0];
	const shoulders = body.arms.map(bone => joint(man, body, bone));
	// which arm is the right one is read from the body itself
	const sides = shoulders.map(at => dot(sub(at, shoulders[0]), right) + dot(sub(at, shoulders[1]), right));
	const rightArm = sides[0] > sides[1] ? 0 : 1;
	const chest = add([0, 0, 0], add(shoulders[0], shoulders[1]), 0.5);
	const move = reload === null ? null : getReloadMove(reload, isBelt);
	const over = move?.tilt ?? 0;

	const down = mix(mix(0.3, pitch, raise), -0.25, over) - kick * 0.1;
	// carried low, the muzzle points out to the side, where it is seen from behind
	const aim = mix(turn - 0.55, yaw, Math.max(raise, over));
	const forward: Point = [Math.sin(aim) * Math.cos(down), -Math.sin(down), Math.cos(aim) * Math.cos(down)];
	const level = unit(cross(up, forward));
	const high = cross(forward, level);
	// turned over about the barrel while being changed
	const roll = over * 0.6;
	const x = add(add([0, 0, 0], level, Math.cos(roll)), high, -Math.sin(roll));
	const y = add(add([0, 0, 0], high, Math.cos(roll)), level, Math.sin(roll));
	const grip = add(add(add(chest,
		right, mix(0.33, 0.19, raise) * scale),
		up, mix(mix(-0.27, -0.07, raise), -0.14, over) * scale),
		ahead, (mix(0.2, 0.22, raise) - kick * 0.025 - over * 0.02) * scale);

	const place = (offset: Point): Mat4 => {
		const at = add(add(add(grip, x, offset[0] * scale), y, offset[1] * scale), forward, offset[2] * scale);

		return new Mat4(new Float64Array([
			x[0] * scale, x[1] * scale, x[2] * scale, 0,
			y[0] * scale, y[1] * scale, y[2] * scale, 0,
			forward[0] * scale, forward[1] * scale, forward[2] * scale, 0,
			man.x + at[0], man.y + at[1], man.z + at[2], 1
		]));
	};
	const onGun = ([a, b, c]: Point): Point => add(add(add(grip, x, a * scale), y, b * scale), forward, c * scale);
	const free: Point = move ? move.hand : isShort ? [0.02, -0.02, 0.02] : getRest(isBelt);
	const pole = (side: number): Point => add(add(add([0, 0, 0], right, side * 0.7), up, -1), ahead, -0.2);

	reach(man, body, rightArm, onGun([0, -0.02, -0.01]), pole(1));
	reach(man, body, 1 - rightArm, onGun(free), pole(-1));

	return {
		weapon: place([0, 0, 0]),
		magazine: move && !move.magazine ? null : place(move?.magazine ?? [0, 0, 0])
	};
}
