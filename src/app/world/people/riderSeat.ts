// How the player's body sits at the moment it is thrown off a scooter (#529): written over the bones it stood with, so that the
// fall begins on the seat. 自己寫：partmoor 的 `sit` 是照一張椅子把整個模型烤成一個姿勢，這裡只要 15 根骨頭的角度

/** Radians about the axis from side to side: a thigh forward is negative, a knee bends the other way */
const Bends: Record<string, number> = {Chest: 0.12, Head: -0.1, Thigh: -1.35, Shin: 1.45, Foot: -0.1, UpperArm: -0.95, Forearm: -0.35};
/** Metres the hips are moved from where they are when standing: down onto the seat, and back */
const Seat = {down: 0.12, back: 0.3};

type Bone = {name: string; parent: number; at: number[]};

/**
 * The same seat as the living riders (`street/riderPose.ts`), for a body with bones: written over the bones of this frame.
 * The bike leans and dips about the ground under it, so the rider does too
 */
export function sitAsRider(
	man: {bones: Float32Array; turn: number; scale: number},
	person: {bones: Bone[]; tracks: Map<string, number[]>},
	pitch: number,
	lean: number
): void {
	const {bones: rows, turn, scale} = man;
	const world: {turn: number[]; at: number[]}[] = [];
	// heading, then pitch, then lean, as the scooter is turned (three/tiltedScooters.ts)
	const [sy, cy, sx, cx, sz, cz] = [turn, pitch, lean].flatMap(angle => [Math.sin(angle), Math.cos(angle)]);
	const stance = [
		cy * cz + sy * sx * sz, sy * sx * cz - cy * sz, sy * cx,
		cx * sz, cx * cz, -sx,
		cy * sx * sz - sy * cz, sy * sz + cy * sx * cz, cy * cx
	].map(value => value * scale);

	person.bones.forEach(({name, parent, at}, i) => {
		const local = toMatrix(person.tracks.get(`${name}.rotation`));
		const over = world[parent];
		const moved = person.tracks.get(`${name}.translation`) ?? [0, 0, 0];
		const bone = over ? {
			turn: multiply(over.turn, local),
			at: add(over.at, apply(over.turn, at.map((value, k) => value - person.bones[parent].at[k])))
		} : {turn: local, at: add(at, moved)};

		world.push(bone);

		const turned = multiply(stance, bone.turn);
		const shift = add(apply(stance, bone.at), apply(turned, at).map(value => -value));

		for (let row = 0; row < 3; row++) {
			rows.set([...turned.slice(row * 3, row * 3 + 3), shift[row]], (i * 3 + row) * 4);
		}
	});
}

const add = (a: number[], b: number[]): number[] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Matrices of 3x3, row after row */
const apply = (m: number[], [x, y, z]: number[]): number[] => [0, 3, 6].map(i => m[i] * x + m[i + 1] * y + m[i + 2] * z);
const multiply = (a: number[], b: number[]): number[] => [0, 3, 6].flatMap(i =>
	[0, 1, 2].map(k => a[i] * b[k] + a[i + 1] * b[3 + k] + a[i + 2] * b[6 + k]));
const toMatrix = ([x, y, z, w]: number[]): number[] => [
	1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
	2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
	2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
];

/** `man.bones`: three rows of four numbers for each bone, from the resting body to the place of the man */
export default function sitOnScooter(man: {bones: Float32Array; turn: number; scale: number}, bones: Bone[]): void {
	const {bones: rows, turn, scale} = man;
	const [sin, cos] = [Math.sin(turn) * scale, Math.cos(turn) * scale];
	const root = [cos, 0, sin, -sin * Seat.back, 0, scale, 0, -Seat.down * scale, -sin, 0, cos, -cos * Seat.back];

	bones.forEach(({name, parent, at: [, y, z]}, i) => {
		const over = parent < 0 ? root : rows.subarray(parent * 12, parent * 12 + 12);
		const angle = Bends[name.split('.')[0]] ?? 0;
		const [s, c] = [Math.sin(angle), Math.cos(angle)];
		// turned about its own joint
		const [upY, upZ] = [y - (c * y - s * z), z - (s * y + c * z)];

		for (let row = 0; row < 12; row += 4) {
			const [a, b, d, e] = [over[row], over[row + 1], over[row + 2], over[row + 3]];

			rows.set([a, b * c + d * s, d * c - b * s, b * upY + d * upZ + e], i * 12 + row);
		}
	});
}
