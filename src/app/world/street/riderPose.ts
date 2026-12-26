/**
 * Somebody of partmoor's `people` sat on the library's scooter: hips on the seat, feet on the floorboard, hands round the grips.
 * 自己寫 people：partmoor 的 people 只有站姿和走路的動作，沒有坐姿和「手腳要到哪一點」的算法
 */

type Vec = [number, number, number];
/** Three columns: where the x, y and z axis go */
type Turn = [Vec, Vec, Vec];

/** Points of `vehicles/scooter.glb`, metres; the nose is to +z, the right side of these pairs is mirrored */
export const Scooter = {
	/** Where the rider sits; behind that it steps up to 0.80 */
	seatTop: 0.752,
	/** The middle of the rubber */
	grip: <Vec>[0.245, 0.945, 0.42],
	gripRadius: 0.022,
	floor: 0.342,
	/** The ankle on the floorboard */
	ankle: [0.088, 0.13]
};

/** Under the hip joint: half a thigh, pressed into the seat */
const SeatToHip = 0.066;
/** Sat as far back as the arms allow, but not off these */
const HipBack = -0.28;
const HipFront = -0.12;
/** Part of the length of the arm in use when the hands are on the grips: a little bent */
const Reach = 0.97;
const Lean = {root: 0.12, chest: 0.24, head: 0.04};
/** From the wrist to the middle of the palm, along the hand, and from there down to the middle of the grip */
const Palm = 0.075;

const add = (a: Vec, b: Vec, k: number = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec, b: Vec): Vec => add(a, b, -1);
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Vec): number => Math.hypot(...a);
const unit = (a: Vec): Vec => <Vec>a.map(v => v / (size(a) || 1));
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apply = ([x, y, z]: Turn, v: Vec): Vec => add(add(add([0, 0, 0], x, v[0]), y, v[1]), z, v[2]);
const transpose = (m: Turn): Turn => [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]) as Turn;
const multiply = (a: Turn, b: Turn): Turn => b.map(column => apply(a, column)) as Turn;
const pitch = (angle: number): Turn => [
	[1, 0, 0], [0, Math.cos(angle), Math.sin(angle)], [0, -Math.sin(angle), Math.cos(angle)]
];

/** The axes of a limb: along it, and which way its front looks */
function frame(along: Vec, front: Vec): Turn {
	const a = unit(along);
	const f = unit(add(front, a, -dot(front, a)));

	return [a, f, cross(a, f)];
}

const between = (from: Turn, to: Turn): Turn => multiply(to, transpose(from));

function toQuaternion([x, y, z]: Turn): number[] {
	const trace = x[0] + y[1] + z[2];

	if (trace > 0) {
		const s = Math.sqrt(trace + 1) * 2;

		return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
	}

	if (x[0] > y[1] && x[0] > z[2]) {
		const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;

		return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
	}

	if (y[1] > z[2]) {
		const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;

		return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
	}

	const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;

	return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

/** Where the knee or elbow goes, pushed out towards `pole` */
function middle(from: Vec, to: Vec, upper: number, lower: number, pole: Vec): {at: Vec; out: Vec} {
	const line = sub(to, from);
	const distance = Math.min(size(line), (upper + lower) * 0.999);
	const along = unit(line);
	const out = unit(add(pole, along, -dot(pole, along)));
	const near = (distance * distance + upper * upper - lower * lower) / (2 * distance);

	return {at: add(add(from, along, near), out, Math.sqrt(Math.max(0, upper * upper - near * near))), out};
}

export interface RidingPose {
	/** For `bakePose` */
	tracks: Map<string, number[]>;
	/** Takes a point of the resting head (1.70 m person) to the scooter, metres */
	head: (point: Vec) => Vec;
	headTurn: (direction: Vec) => Vec;
	/** Where the wrists and ankles came to be, metres: right and left */
	wrists: Vec[];
	ankles: Vec[];
}

export function getRidingPose({bones, tall}: PartmoorPerson): RidingPose {
	const rest = new Map(bones.map(bone => [bone.name, <Vec>bone.at]));
	const at = (name: string): Vec => rest.get(name);
	const metres = (v: Vec): Vec => <Vec>v.map(x => x / tall);
	const world = new Map<string, Turn>();
	const tracks = new Map<string, number[]>();

	const rootTurn = pitch(Lean.root);
	const chestTurn = pitch(Lean.root + Lean.chest);
	const headTurn = pitch(Lean.head);
	const arm = size(sub(at('Forearm.R'), at('UpperArm.R'))) + size(sub(at('Grip.R'), at('Forearm.R')));
	const hipRest: Vec = [0, at('Thigh.R')[1], at('Thigh.R')[2]];

	// the hand comes to the grip from behind and above, the palm on top of it
	const handAlong = unit([0, -0.35, 1]);
	const palmDown = unit(add([0, -1, 0], handAlong, -dot([0, -1, 0], handAlong)));
	const gripAt = (side: number): Vec => metres([Scooter.grip[0] * side, Scooter.grip[1], Scooter.grip[2]]);
	const wristAt = (side: number): Vec => add(
		add(gripAt(side), handAlong, -Palm + 0.008), palmDown, -(Scooter.gripRadius / tall + 0.01)
	);

	let root: Vec;
	let chest: Vec;
	const place = (name: string): Vec => add(chest, apply(chestTurn, sub(at(name), at('Chest'))));

	for (let z = HipBack; z <= HipFront; z += 0.01) {
		const hip = metres([0, Scooter.seatTop + SeatToHip, z]);
		root = sub(hip, apply(rootTurn, sub(hipRest, at('Root'))));
		chest = add(root, apply(rootTurn, sub(at('Chest'), at('Root'))));

		if (size(sub(wristAt(1), place('UpperArm.R'))) < arm * Reach) {
			break;
		}
	}

	world.set('Root', rootTurn).set('Chest', chestTurn).set('Head', headTurn);
	tracks.set('Root.translation', sub(root, at('Root')));

	for (const [name, side] of <[string, number][]>[['R', 1], ['L', -1]]) {
		const front: Vec = [0, 0, 1];
		const limb = (upper: string, lower: string, end: string, from: Vec, to: Vec, pole: Vec, bend: number): void => {
			const [a, b, c] = [at(upper), at(lower), at(end)];
			const {at: joint, out} = middle(from, to, size(sub(b, a)), size(sub(c, b)), pole);
			const face = <Vec>out.map(v => v * bend);
			world.set(upper, between(frame(sub(b, a), front), frame(sub(joint, from), face)));
			world.set(lower, between(frame(sub(c, b), front), frame(sub(to, joint), face)));
		};

		const thigh = add(root, apply(rootTurn, sub(at(`Thigh.${name}`), at('Root'))));
		const ankle: Vec = [
			Scooter.ankle[0] * side / tall, Scooter.floor / tall + at(`Foot.${name}`)[1], Scooter.ankle[1] / tall
		];
		limb(`Thigh.${name}`, `Shin.${name}`, `Foot.${name}`, thigh, ankle, [side * 0.12, 0.6, 1], 1);
		world.set(`Foot.${name}`, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);

		limb(`UpperArm.${name}`, `Forearm.${name}`, `Grip.${name}`, place(`UpperArm.${name}`), wristAt(side), [side * 0.7, -1, -0.3], -1);
		// a resting palm looks at the thigh
		const hand = between(frame([0, -1, 0], [-side, 0, 0]), frame(handAlong, palmDown));
		world.set(`Grip.${name}`, hand);
	}

	for (const {name, parent} of bones) {
		const turn = world.get(name);
		tracks.set(`${name}.rotation`, toQuaternion(
			parent < 0 ? turn : multiply(transpose(world.get(bones[parent].name)), turn)
		));
	}

	const neck = place('Head');

	return {
		tracks,
		head: point => <Vec>add(neck, apply(headTurn, sub(point, at('Head')))).map(v => v * tall),
		headTurn: direction => apply(headTurn, direction),
		wrists: [1, -1].map(side => <Vec>wristAt(side).map(v => v * tall)),
		ankles: [1, -1].map(side => [Scooter.ankle[0] * side, Scooter.floor + at('Foot.R')[1] * tall, Scooter.ankle[1]])
	};
}

/**
 * The hands of the resting body with the fingers closed: whatever lies past the palm is wound round a bar.
 * The bones end at the wrist, so this is done on the points themselves
 */
export function closeHands({mesh, bones, tall}: PartmoorPerson): Float32Array {
	const position = mesh.position.slice();
	const radius = Scooter.gripRadius / tall + 0.012;

	for (const [index, side] of [[8, -1], [14, 1]]) {
		const wrist = bones[index].at;

		for (let v = 0; v < position.length / 3; v++) {
			const weight = [0, 1, 2, 3].reduce((sum, k) => sum + (mesh.joints[v * 4 + k] === index ? mesh.weights[v * 4 + k] : 0), 0);
			const past = wrist[1] - position[v * 3 + 1] - Palm;

			if (weight < 128 || past <= 0) {
				continue;
			}

			// towards the palm
			const inwards = -(position[v * 3] - wrist[0]) * side;
			const angle = Math.min(past / radius, Math.PI * 1.1);
			const arm = Math.max(0.004, radius - inwards);
			position[v * 3] = wrist[0] - side * (radius - arm * Math.cos(angle));
			position[v * 3 + 1] = wrist[1] - Palm - arm * Math.sin(angle);
		}
	}

	return position;
}
