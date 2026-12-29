/**
 * How the living look when they are pulled out of hiding (#773): arms up in front of the face, and backing away on the
 * seat. Made from the library's own `Fear` and `CowerFlat`, with the arms set anew
 * 自己寫 動作改姿勢：partmoor 的 motion 只讀現成動作
 */
type Clips = Record<string, PartmoorMotionClip>;
type Clip = PartmoorMotionClip & {frames: number; turn: Record<string, Float32Array>; move: Float32Array};

/** Turn about x, then z */
function turn(x: number, z: number): number[] {
	const [a, b, e, f] = [Math.sin(x / 2), Math.cos(x / 2), Math.sin(z / 2), Math.cos(z / 2)];

	return [f * a, -a * e, b * e, f * b];
}

/** The bone stays so for the whole motion */
function still(clip: Clip, x: number, z: number): Float32Array {
	const out = new Float32Array((clip.frames + 1) * 4);

	for (let f = 0; f <= clip.frames; f++) {
		out.set(turn(x, z), f * 4);
	}

	return out;
}

/** 估：upper arms forward and a little together, forearms bent up in front of the face */
function armsUp(clip: Clip, name: string): Clip {
	return {
		...clip, name,
		turn: {
			...clip.turn,
			'UpperArm.L': still(clip, -1.35, -0.25), 'Forearm.L': still(clip, -1.5, -0.35),
			'UpperArm.R': still(clip, -1.15, 0.25), 'Forearm.R': still(clip, -1.7, 0.35)
		}
	};
}

export default function scaredPose(motions: Clips): Clips {
	return {
		...motions,
		...(motions.Fear ? {Shield: armsUp(motions.Fear as Clip, 'Shield')} : {}),
		...(motions.CowerFlat ? {Scoot: armsUp(motions.CowerFlat as Clip, 'Scoot')} : {})
	};
}
