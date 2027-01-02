// What goes on by itself on the island (#1194): the glove puppets of the temple yard, the beam of the
// lighthouse, the lamps over a small stage. Who says what and when
// is in src/resources/reserved/town/shows.json, in the island's own meters and seconds from the beginning of the play

/** Into the play, seconds; who; what */
type Line = [at: number, who: string, text: string];
type Move = [at: number, who: string, kind: string];

export interface PuppetShow {
	/** The middle of the stage on the ground, and where its front looks: 0 south */
	at: number[];
	turn: number;
	hours: number[];
	/** The whole play; then it begins anew */
	seconds: number;
	/** From how far its words are heard, meters */
	near: number;
	/** Of the front board, above the ground, and how far in front of the middle of the stage the puppets are */
	lane: number[];
	/** Two halves, hung up at their outer edges: how far from the middle, the height of their middle, seconds to open */
	curtain: {side: number; y: number; z: number; seconds: number};
	/** By a name: the model, what it is called, and how far the file has it over its own ground */
	cast: Record<string, {slot: string; name: string; lift: number}>;
	/** It is carried from one moment on, and stands on the board from another */
	lamp: {from: number; holder: string; down: number};
	lines: Line[];
	/** Of each: when, where across the stage, and 1 above the board or 0 below it */
	keys: Record<string, number[][]>;
	moves: Move[];
	cues: [at: number, sound: string][];
	sounds: Record<string, {path: string; volume: number; rate: number}>;
}

export interface ShowFile {
	puppets: PuppetShow;
	/** `turns` in a second, `seen` from so many meters */
	beam: {at: number[]; long: number; wide: number; turns: number; color: number[]; seen: number};
	/** Lamps over a small stage, shining down */
	spots: {hours: number[]; long: number; wide: number; lamps: {at: number[]; color: number[]}[]};
}

const [LungeSeconds, LungeReach] = [0.38, 0.42];
const [FlipSeconds, FlipHeight] = [0.75, 0.55];
const FallSeconds = 0.45;
const BowSeconds = 1.4;
const SaySeconds = 5.2;
/** How far below the board one is who is not on */
const Sink = 1.15;

/** A puppet at a moment: across and up, how it leans, and its arms and head. Radians */
export interface PuppetPose {
	isSeen: boolean;
	x: number;
	y: number;
	/** -1 to the left of who watches, 1 to the right */
	face: number;
	nod: number;
	roll: number;
	arms: [number, number];
	head: number;
}

const between = (keys: number[][], time: number): {x: number; up: number; isWalking: boolean} => {
	const next = keys.findIndex(([at]) => at > time);

	if (next <= 0) {
		const [, x, up] = keys[next < 0 ? keys.length - 1 : 0];

		return {x, up, isWalking: false};
	}

	const [[from, ax, aUp], [to, bx, bUp]] = [keys[next - 1], keys[next]];
	const share = (time - from) / (to - from);

	return {x: ax + (bx - ax) * share, up: aUp + (bUp - aUp) * share, isWalking: Math.abs(bx - ax) > 0.05 && aUp > 0.5 && bUp > 0.5};
};

/** The last one of a kind that is not over, seconds ago, or null */
function sinceMove(moves: Move[], who: string, kind: string, time: number, seconds: number): number | null {
	for (let i = moves.length - 1; i >= 0; i--) {
		const [at, whose, what] = moves[i];

		if (at <= time && whose === who && what === kind) {
			return time - at < seconds ? time - at : null;
		}
	}

	return null;
}

/** Who lies there fell so many seconds ago */
function sinceFall(moves: Move[], who: string, time: number): number | null {
	const last = moves.filter(([at, whose, what]) => at <= time && whose === who && (what === 'fall' || what === 'getup')).pop();

	return last?.[2] === 'fall' ? time - last[0] : null;
}

/** What is being said at a moment */
export const getLine = ({lines}: Pick<PuppetShow, 'lines'>, time: number): Line | null => (
	lines.filter(([at]) => at <= time && time - at < SaySeconds).pop() ?? null
);

/** How somebody of the cast moves, `time` seconds into the play */
export function getPuppet(show: Pick<PuppetShow, 'keys' | 'moves' | 'lines'>, who: string, time: number): PuppetPose {
	const {keys, moves} = show;
	const {x, up, isWalking} = between(keys[who], time);
	// towards the nearest of the others, or the middle
	const others = Object.keys(keys).filter(name => name !== who).map(name => between(keys[name], time)).filter(other => other.up > 0.5)
		.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
	const face = Math.sign((others[0]?.x ?? 0) - x) || 1;
	const pose: PuppetPose = {isSeen: up > 0.02, x, y: -Sink * (1 - up), face, nod: 0, roll: 0, arms: [0, 0], head: 0};
	const beat = time * Math.PI * 2;
	const lunge = sinceMove(moves, who, 'lunge', time, LungeSeconds);
	const flip = sinceMove(moves, who, 'flip', time, FlipSeconds);
	const fall = sinceFall(moves, who, time);
	const bow = sinceMove(moves, who, 'bow', time, BowSeconds);

	pose.y += isWalking ? Math.abs(Math.sin(beat * 1.6)) * 0.05 : Math.sin(beat * 0.35 + who.length) * 0.015;

	if (lunge !== null) {
		const reach = Math.sin(Math.PI * lunge / LungeSeconds);

		pose.x += face * LungeReach * reach;
		pose.roll -= face * 0.35 * reach;
		pose.arms[1] = -1.6 * reach;
	}

	if (flip !== null) {
		const share = flip / FlipSeconds;

		pose.y += FlipHeight * Math.sin(Math.PI * share);
		pose.roll -= face * Math.PI * 2 * share * share * (3 - 2 * share);
	}

	if (fall !== null) {
		const share = Math.min(1, fall / FallSeconds);

		pose.roll += face * Math.PI / 2 * share;
		pose.y -= 0.12 * share;
	}

	if (bow !== null) {
		pose.nod = 0.7 * Math.sin(Math.PI * bow / BowSeconds);
	}

	if (fall === null && getLine(show, time)?.[1] === who) {
		pose.arms = [-0.6 - 0.4 * Math.sin(beat * 1.3), Math.min(pose.arms[1], -0.4 - 0.5 * Math.sin(beat * 1.7 + 1))];
		pose.head = 0.12 * Math.sin(beat * 1.1);
	}

	return pose;
}

/** What sounds between two moments, also where the play begins anew in between */
export const getCues = ({cues}: Pick<PuppetShow, 'cues'>, from: number, to: number): string[] => (
	cues.filter(([at]) => from <= to ? at > from && at <= to : at > from || at <= to).map(([, sound]) => sound)
);
