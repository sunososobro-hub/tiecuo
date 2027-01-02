/**
 * What the people of the island do with their hands and knees (#1194): kneel and bow, sit, sweep, hold incense, play the guitar.
 * Made from the library's own `Idle`, with the bones set anew. Each one is a round that ends as it begins
 * 自己寫 動作改姿勢：partmoor 的 motion 只讀現成動作
 */
type Clips = Record<string, PartmoorMotionClip>;
type Clip = PartmoorMotionClip & {frames: number; turn: Record<string, Float32Array>; move: Float32Array};
/** About x (forward is less than 0 for an arm or a thigh, more for the chest and a shin), about y and about z */
type Turn = [number, number?, number?];

interface Pose {
	seconds: number;
	/** Meters the hips are lower than in standing, and farther back. `t`: seconds into the round */
	sink?: number | ((t: number) => number);
	back?: number;
	/** The left one (-x); the right one is its mirror unless it has a line of its own. `t`: seconds into the round */
	bones: (t: number) => Record<string, Turn>;
}

/** Of a round. What lies between is blended */
const FramesPerSecond = 12;
const Around = Math.PI * 2;

/** 0 before `from`, 1 after `to` */
const step = (from: number, to: number, t: number): number => {
	const share = Math.min(1, Math.max(0, (t - from) / (to - from)));

	return share * share * (3 - 2 * share);
};

/** Up at `from`, down again at `to`, each taking `ease` seconds */
const during = (from: number, to: number, t: number, ease: number = 0.5): number => step(from, from + ease, t) - step(to - ease, to, t);

/** Three bows, one after another, from `from` on, each taking `long` seconds. 0 upright, 1 down */
const bows = (from: number, long: number, t: number): number => {
	const into = t - from;

	return into <= 0 || into >= long * 3 ? 0 : Math.sin(Math.PI * (into % long) / long) ** 2;
};

/** Palms together in front of the chest */
const Praying: Record<string, Turn> = {'UpperArm.L': [-0.62, 0, 0.12], 'Forearm.L': [-1.75, 0, 0.7]};
/** On the heels */
const Kneeling: Record<string, Turn> = {'Thigh.L': [-1.32, 0, -0.1], 'Shin.L': [2.62], 'Foot.L': [0.85]};
const KneelSink = 0.63;
/** On a chair: shins straight down */
const Seated: Record<string, Turn> = {'Thigh.L': [-1.48, 0, -0.07], 'Shin.L': [1.48], 'Foot.L': [0]};
const SeatSink = 0.5;
/** Hands on the knees */
const Resting: Record<string, Turn> = {'UpperArm.L': [-0.42, 0, 0.02], 'Forearm.L': [-0.82, 0, 0.1]};
/** Legs crossed on a cushion */
const Crossed: Record<string, Turn> = {'Thigh.L': [-1.68, 0.3, -0.72], 'Shin.L': [2.3, 0, 0.95], 'Foot.L': [0.7]};
const CrossedSink = 0.72;

/** Lying turns about the feet, which are `at`: the head to the back on the back, forward on the face. Half as thick as a body, up */
const LieSink = -0.12;

const breath = (t: number, seconds: number, size: number = 0.02): number => Math.sin(t / seconds * Around * Math.round(seconds / 4)) * size;

export const FolkPoses: Record<string, Pose> = {
	/** Asleep on the back */
	lie: {seconds: 8, sink: LieSink, bones: t => ({
		Root: [-Math.PI / 2], Chest: [breath(t, 8, 0.04)], Head: [0.1, 0.25], 'UpperArm.L': [-0.1, 0, 0.12], 'Forearm.L': [-0.5, 0, 0.3]
	})},
	/** On the face, the head to one side */
	lieFront: {seconds: 8, sink: LieSink, bones: t => ({
		Root: [Math.PI / 2], Chest: [breath(t, 8, 0.04)], Head: [-0.15, 1.1], 'UpperArm.L': [-0.25, 0, 0.1], 'Forearm.L': [-0.3]
	})},
	/** On one side, the knees drawn up */
	lieSide: {seconds: 8, sink: LieSink - 0.08, bones: t => ({
		Root: [0, Math.PI / 2, -Math.PI / 2], Chest: [0.08 + breath(t, 8, 0.04)], Head: [0.2], 'Thigh.L': [-0.8], 'Shin.L': [1.3],
		'UpperArm.L': [-0.9, 0, 0.1], 'Forearm.L': [-1.1]
	})},
	/** Behind a stall or a counter */
	serve: {seconds: 8, bones: t => {
		const busy = during(1, 5, t, 0.8) * Math.sin(t * Math.PI * 1.5);

		return {
			Chest: [0.1 + breath(t, 8)], Head: [0.02, 0.18 * during(4.5, 7.5, t, 0.8)],
			'UpperArm.L': [-0.5 + 0.06 * busy, 0, 0.06], 'Forearm.L': [-0.85 - 0.16 * busy, 0, 0.2],
			'UpperArm.R': [-0.5 - 0.06 * busy, 0, -0.06], 'Forearm.R': [-0.85 + 0.16 * busy, 0, -0.2]
		};
	}},
	/** Calls out and waves one over */
	call: {seconds: 6, bones: t => {
		const up = during(0.5, 4.5, t, 0.7);

		return {
			Chest: [0.05], Head: [-0.05], 'UpperArm.L': [-0.4, 0, 0.05], 'Forearm.L': [-0.7, 0, 0.2],
			'UpperArm.R': [-0.5 - 0.5 * up, 0, 0.06 + 0.75 * up], 'Forearm.R': [-0.8 - 1.2 * up, 0, up * 0.35 * Math.sin(t * 8)]
		};
	}},
	/** Stands with the hands behind the back */
	stand: {seconds: 8, bones: t => ({
		Chest: [0.02 + breath(t, 8)], Head: [0.04, 0.3 * Math.sin(t / 8 * Around)],
		'UpperArm.L': [0.42, 0, 0.1], 'Forearm.L': [-0.5, 0, 0.75]
	})},
	/** Incense or only the hands before the chest, three bows, then a while still */
	bow: {seconds: 14, bones: t => {
		const down = bows(1, 3.2, t);

		return {...Praying, Chest: [0.03 + 0.55 * down], Head: [0.1 + 0.25 * down]};
	}},
	pray: {seconds: 8, bones: t => ({...Praying, Chest: [0.05 + breath(t, 8)], Head: [0.18]})},
	/** On the knees, down to the floor three times */
	kneel: {seconds: 15, sink: KneelSink, back: 0.12, bones: t => {
		const down = bows(1, 3.4, t);

		return {
			...Kneeling, Chest: [0.08 + 1.12 * down], Head: [0.12 + 0.2 * down],
			'UpperArm.L': [-0.62 - 0.95 * down, 0, 0.12], 'Forearm.L': [-1.75 + 1.1 * down, 0, 0.62 - 0.5 * down]
		};
	}},
	/** On the knees, the palms together */
	kneelStill: {seconds: 8, sink: KneelSink, back: 0.12, bones: t => ({...Kneeling, ...Praying, Chest: [0.08 + breath(t, 8)], Head: [0.2]})},
	/** On the knees with two blocks in the hands, which are thrown */
	toss: {seconds: 9, sink: KneelSink, back: 0.12, bones: t => {
		const thrown = during(4, 5.6, t, 0.35);

		return {
			...Kneeling, Chest: [0.1 + 0.22 * during(1, 3.4, t) + 0.2 * thrown], Head: [0.15 + 0.3 * step(4.2, 4.8, t) - 0.3 * step(8, 9, t)],
			'UpperArm.L': [-0.62 - 0.35 * thrown, 0, 0.12 - 0.2 * thrown], 'Forearm.L': [-1.75 + 1.05 * thrown, 0, 0.62 - 0.6 * thrown]
		};
	}},
	/** On the knees, one hand striking a wooden fish */
	strike: {seconds: 4, sink: KneelSink, back: 0.12, bones: t => ({
		...Kneeling, Chest: [0.1], Head: [0.2],
		'UpperArm.L': [-0.62, 0, 0.12], 'Forearm.L': [-1.75, 0, 0.6],
		'UpperArm.R': [-0.55, 0, 0], 'Forearm.R': [-1.1 - 0.4 * Math.abs(Math.sin(t * Math.PI)), 0, -0.25]
	})},
	/** The same on the feet */
	knock: {seconds: 4, bones: t => ({
		Chest: [0.1], Head: [0.2],
		'UpperArm.L': [-0.62, 0, 0.1], 'Forearm.L': [-1.75, 0, 0.55],
		'UpperArm.R': [-0.5, 0, 0], 'Forearm.R': [-0.95 - 0.4 * Math.abs(Math.sin(t * Math.PI)), 0, -0.2]
	})},
	/** Legs crossed, hands in the lap */
	meditate: {seconds: 8, sink: CrossedSink, back: 0.05, bones: t => ({
		...Crossed, Chest: [0.02 + breath(t, 8)], Head: [0.12], 'UpperArm.L': [-0.28, 0, 0.02], 'Forearm.L': [-1.05, 0, 0.72]
	})},
	sit: {seconds: 8, sink: SeatSink, back: 0.1, bones: t => ({
		...Seated, ...Resting, Chest: [0.06 + breath(t, 8)], Head: [0.05, 0.35 * Math.sin(t / 8 * Around)]
	})},
	/** Sat at a table, moving a piece or pouring tea now and then */
	table: {seconds: 10, sink: SeatSink, back: 0.1, bones: t => {
		const reach = during(3, 6, t, 0.8);

		return {
			...Seated, Chest: [0.14 + 0.12 * reach], Head: [0.25], 'UpperArm.L': [-0.55, 0, 0.05], 'Forearm.L': [-0.95, 0, 0.35],
			'UpperArm.R': [-0.55 - 0.45 * reach, 0, -0.03], 'Forearm.R': [-0.95 + 0.45 * reach, 0, -0.3]
		};
	}},
	/** Standing, something in the right hand that goes up to the mouth and down again */
	snack: {seconds: 3, bones: t => {
		const bite = Math.sin(t / 1.5 * Math.PI) ** 2;

		return {'UpperArm.R': [-0.45 - 0.35 * bite, 0, -0.1], 'Forearm.R': [-1.3 - 0.75 * bite, 0, -0.4], Head: [0.05 + 0.08 * bite]};
	}},
	/** Sat reading aloud, turning a page now and then, tapping a small bell */
	chant: {seconds: 9.6, sink: SeatSink, back: 0.1, bones: t => ({
		...Seated, Chest: [0.16], Head: [0.3 + breath(t, 9.6)], 'UpperArm.L': [-0.5, 0, 0.05], 'Forearm.L': [-1.25, 0, 0.3],
		'UpperArm.R': [-0.5, 0, 0], 'Forearm.R': [-1.15 - 0.25 * during(0.6, 3.4, t) * Math.abs(Math.sin(t * 2.6)) + 0.3 * during(5.4, 7.4, t), 0, -0.3]
	})},
	/** Sat on a step beside a bowl, palms together for a moment */
	beg: {seconds: 12, sink: SeatSink, back: 0.1, bones: t => {
		const thanks = during(7, 11, t, 0.8);

		return {
			...Seated, Chest: [0.22 + 0.2 * bows(8, 1, t)], Head: [0.1],
			'UpperArm.L': [-0.5 - 0.1 * thanks, 0, 0.05 + 0.08 * thanks], 'Forearm.L': [-0.6 - 1.1 * thanks, 0, 0.1 + 0.5 * thanks]
		};
	}},
	/** Long strokes with a broom */
	sweep: {seconds: 4, bones: t => {
		const stroke = Math.sin(t * Math.PI);

		return {
			Chest: [0.28, 0.2 * stroke], Head: [0.2], 'UpperArm.L': [-0.75 - 0.12 * stroke, 0, 0.18], 'Forearm.L': [-0.75, 0, 0.45],
			'UpperArm.R': [-0.5 - 0.15 * stroke, 0, -0.12], 'Forearm.R': [-0.5, 0, -0.35]
		};
	}},
	guitar: {seconds: 4, bones: t => ({
		Chest: [0.06, 0, 0.04 * Math.sin(t / 4 * Around)], Head: [0.14, 0.2 + 0.1 * Math.sin(t / 4 * Around)],
		'UpperArm.L': [-0.12, 0, -0.34], 'Forearm.L': [-1.35 + 0.16 * Math.sin(t * Around * 2), 0, 1.02],
		'UpperArm.R': [-0.5, 0, 0.42], 'Forearm.R': [-1.75, 0, 0.1]
	})},
	flute: {seconds: 8, bones: t => ({
		Chest: [0.05 + breath(t, 8), 0, 0.05 * Math.sin(t / 8 * Around)], Head: [0.12],
		'UpperArm.L': [-0.55, 0, 0.1], 'Forearm.L': [-1.9, 0, 0.42], 'UpperArm.R': [-0.72, 0, -0.1], 'Forearm.R': [-1.35, 0, -0.5]
	})},
	/** Holds a phone or a camera up, then looks at the picture */
	photo: {seconds: 9, bones: t => {
		const up = during(0.5, 6, t, 0.7);

		return {
			Chest: [0.05 - 0.1 * up], Head: [0.3 - 0.32 * up], 'UpperArm.L': [-0.5 - 0.75 * up, 0, 0.1 + 0.1 * up], 'Forearm.L': [-1.3, 0, 0.45],
			'UpperArm.R': [-0.5 - 0.75 * up, 0, -0.1 - 0.1 * up], 'Forearm.R': [-1.3, 0, -0.45]
		};
	}},
	/** Sheet after sheet into the furnace */
	burn: {seconds: 7, bones: t => {
		const throwing = during(2.4, 4.4, t, 0.7);

		return {
			Chest: [0.1 + 0.16 * throwing], Head: [0.14], 'UpperArm.L': [-0.45, 0, 0.05], 'Forearm.L': [-1.2, 0, 0.4],
			'UpperArm.R': [-0.4 - 0.75 * throwing, 0, -0.03], 'Forearm.R': [-1.15 + 0.8 * throwing, 0, -0.3 + 0.25 * throwing]
		};
	}},
	/** Fans the face with one hand */
	fan: {seconds: 4, bones: t => ({
		Chest: [-0.04], Head: [-0.05, 0.2 * Math.sin(t / 4 * Around)], 'UpperArm.L': [0.38, 0, 0.1], 'Forearm.L': [-0.5, 0, 0.7],
		'UpperArm.R': [-0.6, 0, -0.05], 'Forearm.R': [-1.9 + 0.22 * Math.sin(t * Around), 0, -0.3]
	})},
	/** Talks with the hands. The other one of the two begins half a round later */
	talk: {seconds: 8, bones: t => {
		const speaks = during(0.3, 3.8, t, 0.6);
		const beat = Math.sin(t * 5) * speaks;

		return {
			Chest: [0.03], Head: [0.03 + 0.07 * (1 - speaks) * Math.abs(Math.sin(t * 2))], 'UpperArm.L': [-0.12, 0, 0.06], 'Forearm.L': [-0.3, 0, 0.1],
			'UpperArm.R': [-0.12 - 0.3 * speaks, 0, -0.05], 'Forearm.R': [-0.3 - 0.9 * speaks + 0.2 * beat, 0, -0.1]
		};
	}},
	/** One hand up, beads in the other */
	abbot: {seconds: 8, bones: t => ({
		Chest: [0.06 + breath(t, 8)], Head: [0.08, 0.2 * Math.sin(t / 8 * Around)],
		'UpperArm.L': [-0.2, 0, 0.04], 'Forearm.L': [-1, 0, 0.5], 'UpperArm.R': [-0.5, 0, 0], 'Forearm.R': [-1.7, 0, -0.45]
	})}
};

/** What is over the legs too. The others can be done in walking */
export const isStill = (pose: string): boolean => pose !== 'talk';

/** Turn about y, then x, then z, like partmoor's motion */
function euler([x, y = 0, z = 0]: Turn): number[] {
	const [a, b, c, d, e, f] = [Math.sin(x / 2), Math.cos(x / 2), Math.sin(y / 2), Math.cos(y / 2), Math.sin(z / 2), Math.cos(z / 2)];

	return [d * a * f + c * b * e, c * b * f - d * a * e, d * b * e - c * a * f, d * b * f + c * a * e];
}

const at = (value: Pose['sink'], t: number): number => typeof value === 'function' ? value(t) : value ?? 0;

function make(base: Clip, name: string, {seconds, sink, back = 0, bones}: Pose): Clip {
	const frames = Math.round(seconds * FramesPerSecond);
	const turn: Record<string, Float32Array> = {};
	const move = new Float32Array((frames + 1) * 3);

	// what is not set stays as the motion begins
	for (const [bone, track] of Object.entries(base.turn)) {
		turn[bone] = Float32Array.from({length: (frames + 1) * 4}, (_, i) => track[i % 4]);
	}

	for (let frame = 0; frame <= frames; frame++) {
		// the last moment is the first one
		const t = frame % frames / frames * seconds;
		const set = bones(t);

		for (const [bone, angles] of Object.entries(set)) {
			const other = bone.replace('.L', '.R');

			(turn[bone] ??= new Float32Array((frames + 1) * 4)).set(euler(angles), frame * 4);

			if (other !== bone && !set[other]) {
				const [x, y = 0, z = 0] = angles;

				(turn[other] ??= new Float32Array((frames + 1) * 4)).set(euler([x, -y, -z]), frame * 4);
			}
		}

		move.set([base.move[0], base.move[1] - at(sink, t), base.move[2] - back], frame * 3);
	}

	return {...base, name, seconds, metres: 0, frames, turn, move};
}

/** The name a pose has among the motions */
export const folkMotion = (pose: string): string => `Folk ${pose}`;

export default function folkPose(motions: Clips): Clips {
	const idle = motions.Idle as Clip;

	return idle?.turn ? {
		...motions, ...Object.fromEntries(Object.entries(FolkPoses).map(([name, pose]) => [folkMotion(name), make(idle, folkMotion(name), pose)]))
	} : motions;
}
