// How the player's body sits at the moment it is thrown off a scooter (#529): written over the bones it stood with, so that the
// fall begins on the seat. 自己寫：partmoor 的 `sit` 是照一張椅子把整個模型烤成一個姿勢，這裡只要 15 根骨頭的角度

/** Radians about the axis from side to side: a thigh forward is negative, a knee bends the other way */
const Bends: Record<string, number> = {Chest: 0.12, Head: -0.1, Thigh: -1.35, Shin: 1.45, Foot: -0.1, UpperArm: -0.95, Forearm: -0.35};
/** Metres the hips are moved from where they are when standing: down onto the seat, and back */
const Seat = {down: 0.12, back: 0.3};

type Bone = {name: string; parent: number; at: number[]};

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
