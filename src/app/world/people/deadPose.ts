/**
 * How the dead stand and walk (#497): bent over, head on one side, one arm hanging, dragging the right leg, a jerk now and then.
 * Made from the library's own `ZIdle` / `ZWalk`, which only the dead use.
 * 自己寫 動作改姿勢：partmoor 的 motion 只讀現成動作，`shambleTracks` 只給不帶骨頭的定格用
 */
type Clips = Record<string, PartmoorMotionClip>;
/** What partmoor's `readMotions` gives beyond the declared fields */
type Clip = PartmoorMotionClip & {frames: number; turn: Record<string, Float32Array>; move: Float32Array};
type Turn = [number, number, number, number];

/** Turn about y, then x, then z, like partmoor's motion */
function euler(x: number, y: number, z: number): Turn {
	const [a, b, c, d, e, f] = [Math.sin(x / 2), Math.cos(x / 2), Math.sin(y / 2), Math.cos(y / 2), Math.sin(z / 2), Math.cos(z / 2)];

	return [d * a * f + c * b * e, c * b * f - d * a * e, d * b * e - c * a * f, d * b * f + c * a * e];
}

function multiply([ax, ay, az, aw]: number[], [bx, by, bz, bw]: Turn): Turn {
	return [
		aw * bx + ax * bw + ay * bz - az * by,
		aw * by - ax * bz + ay * bw + az * bx,
		aw * bz + ax * by - ay * bx + az * bw,
		aw * bw - ax * bx - ay * by - az * bz
	];
}

/** Each moment of a bone: `keep` of what the motion does (0 = as at rest), then the extra turn */
function bend(clip: Clip, bone: string, keep: number, extra: [number, number, number]): Float32Array {
	const out = new Float32Array((clip.frames + 1) * 4);
	const add = euler(...extra);

	for (let f = 0; f <= clip.frames; f++) {
		const old = clip.turn[bone]?.subarray(f * 4, f * 4 + 4) ?? new Float32Array([0, 0, 0, 1]);
		const sign = old[3] < 0 ? -1 : 1;
		const q = [old[0] * sign * keep, old[1] * sign * keep, old[2] * sign * keep, 1 - keep + old[3] * sign * keep];
		const length = Math.hypot(...q) || 1;

		out.set(multiply(q.map(v => v / length), add), f * 4);
	}

	return out;
}

const Pose: [string, number, [number, number, number]][] = [
	['Chest', 1, [0.24, 0.12, 0.08]],
	['Head', 1, [-0.34, -0.15, 0.42]],
	// the left arm hangs dead, the right one half reaches
	['UpperArm.L', 0.1, [-0.2, 0, 0.06]],
	['Forearm.L', 0.1, [-0.12, 0, 0]],
	['UpperArm.R', 0.55, [-0.35, 0, -0.16]],
	['Forearm.R', 0.6, [-0.45, 0, 0]],
	// the right leg is pulled along, turned out
	['Thigh.R', 0.4, [0.05, -0.3, -0.04]],
	['Shin.R', 0.3, [0.06, 0, 0]],
	['Foot.R', 0.4, [0.1, -0.25, 0]]
];

function bent(clip: Clip): Clip {
	const turn = {...clip.turn};

	for (const [bone, keep, extra] of Pose) {
		turn[bone] = bend(clip, bone, keep, extra);
	}

	return {...clip, turn};
}

/** A third of a second: the head snaps over, the arm jumps */
function twitch(): Clip {
	const frames = 10;
	const track = (from: [number, number, number], to: [number, number, number]): Float32Array => {
		const out = new Float32Array((frames + 1) * 4);

		for (let f = 0; f <= frames; f++) {
			const t = [0, 0.4, 1, 0.5, 0.9, 1, 0.7, 0.5, 0.3, 0.1, 0][f];
			out.set(euler(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t), f * 4);
		}

		return out;
	};

	return {
		name: 'ZTwitch', seconds: 1 / 3, metres: 0, frames, move: new Float32Array((frames + 1) * 3),
		turn: {
			'Head': track([-0.34, -0.15, 0.42], [0, -0.6, 0.8]),
			'UpperArm.R': track([-0.6, 0, -0.16], [-1.1, 0, -0.4])
		}
	};
}

export default function deadPose(motions: Clips): Clips {
	if (!motions.ZIdle || !motions.ZWalk) {
		return motions;
	}

	return {...motions, ZIdle: bent(motions.ZIdle as Clip), ZWalk: bent(motions.ZWalk as Clip), ZTwitch: twitch()};
}
