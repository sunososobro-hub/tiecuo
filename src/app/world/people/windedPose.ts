/**
 * The living out of breath (#860): bent over with the hands on the knees, and, still on the run, stooped and swaying.
 * Made from the library's own `Idle`, with the bones set anew
 * 自己寫 動作改姿勢：partmoor 的 motion 只讀現成動作
 */
type Clips = Record<string, PartmoorMotionClip>;
type Clip = PartmoorMotionClip & {frames: number; turn: Record<string, Float32Array>; move: Float32Array};

/** Longer than either lasts: it is played once */
const Seconds = 12;
const Fps = 30;
const Breaths = 1.3;
/** Metres the hips come down with the knees bent. 估 */
const Sink = 0.08;

/** Turn about x, then z */
function turn(x: number, z: number): number[] {
	const [a, b, e, f] = [Math.sin(x / 2), Math.cos(x / 2), Math.sin(z / 2), Math.cos(z / 2)];

	return [f * a, -a * e, b * e, f * b];
}

/** @param bones turn about x and z of each at a moment, from the wave of the breath and that of the sway */
function make(base: Clip, name: string, sink: number, bones: Record<string, (breath: number, sway: number) => [number, number]>): Clip {
	const frames = Seconds * Fps;
	const out: Record<string, Float32Array> = {};
	const move = new Float32Array((frames + 1) * 3);

	// what is not set stays as the motion begins
	for (const [bone, track] of Object.entries(base.turn)) {
		out[bone] = new Float32Array((frames + 1) * 4);

		for (let f = 0; f <= frames; f++) {
			out[bone].set(track.subarray(0, 4), f * 4);
		}
	}

	for (let f = 0; f <= frames; f++) {
		const breath = Math.sin(f / Fps * Breaths * Math.PI * 2);
		const sway = Math.sin(f / Fps * Math.PI * 1.6);

		for (const [bone, at] of Object.entries(bones)) {
			(out[bone] ??= new Float32Array((frames + 1) * 4)).set(turn(...at(breath, sway)), f * 4);
		}

		move.set([base.move[0], base.move[1] - sink, base.move[2]], f * 3);
	}

	return {...base, name, seconds: Seconds, metres: 0, frames, turn: out, move};
}

export default function windedPose(motions: Clips): Clips {
	const idle = motions.Idle as Clip;

	if (!idle?.turn) {
		return motions;
	}

	const sides = (name: string, x: number, z: number): [string, () => [number, number]][] => (
		[[`${name}.L`, (): [number, number] => [x, z]], [`${name}.R`, (): [number, number] => [x, -z]]]
	);

	return {
		...motions,
		Winded: make(idle, 'Winded', Sink, {
			Chest: b => [0.85 + 0.09 * b, 0],
			Head: b => [-0.35 - 0.12 * b, 0],
			...Object.fromEntries([
				...sides('UpperArm', -1.15, 0.05), ...sides('Forearm', -0.15, 0), ...sides('Thigh', -0.45, 0),
				...sides('Shin', 0.8, 0), ...sides('Foot', -0.35, 0)
			])
		}),
		Stagger: make(idle, 'Stagger', 0, {
			Chest: (b, s) => [0.5 + 0.08 * b, 0.16 * s],
			Head: (b, s) => [-0.15 - 0.1 * b, -0.12 * s],
			'UpperArm.L': (b, s) => [-0.5 + 0.25 * s, 0.2], 'Forearm.L': () => [-0.3, 0],
			'UpperArm.R': (b, s) => [-0.5 - 0.25 * s, -0.2], 'Forearm.R': () => [-0.3, 0]
		})
	};
}
