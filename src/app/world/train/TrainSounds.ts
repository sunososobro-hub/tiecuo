import {stepTrainSound, trainAxles, trainJoints} from '../../../../partmoor/rail/src/people/ride/rail.js';
import type {SoundGraph} from "~/app/controls/DriveSounds";
import type TrainLine from "~/app/world/train/TrainLine";
import {soundFiles} from "~/street/sounds.js";
import ModelLibrary from "~/app/world/ModelLibrary";

// What the scenery train sounds like (#1327). How loud and how high is partmoor's `rail`, the files are the library's; here
// they are played, under the same volume and mute as everything else

/** Loudness of each file, beside what `rail` says. 估：不是聽過調的 */
const Levels = {
	rail_roll_loop: 0.9, rail_motor_loop: 0.5, rail_brake_loop: 0.9, rail_clack: 0.9, rail_door_open: 0.35, rail_door_close: 0.35
};
type Name = keyof typeof Levels;
const Loops = {roll: 'rail_roll_loop', motor: 'rail_motor_loop', brake: 'rail_brake_loop'} as const;
/** Hz the motor's file was made at */
const Made = 174.61;
/** Meters within which the files are fetched, and beyond which nothing is heard */
const Near = 150;
const Silent = 200;
/** Meters at which it is half as loud */
const Half = 14;
/** Inside: Hz above which the walls keep it out, and how dull the world is (0 to 1) */
const Wall = 900;
const World = 0.3;
const Open = 18000;

/** Share of the loudness that is left so many meters away */
export const getLoudness = (away: number): number => away > Silent ? 0 : 1 / (1 + (away / Half) ** 2);

interface Loop {
	source: AudioBufferSourceNode;
	gain: GainNode;
}

export default class TrainSounds {
	private readonly clips: Map<Name, AudioBuffer> = new Map();
	private readonly loops: Map<keyof typeof Loops, Loop> = new Map();
	private isAsked: boolean = false;
	private state: {speed: number; acceleration: number} = {speed: 0, acceleration: 0};
	private before: number = null;
	private clacks: number = 0;
	private heard: {opened: number; closed: number} = null;
	private wall: BiquadFilterNode = null;
	private loudness: GainNode = null;
	private isInside: boolean = false;

	public constructor(private readonly getGraph: () => SoundGraph | null) {
	}

	private load(context: AudioContext): void {
		this.isAsked = true;
		const files = soundFiles() as Record<string, {file: string}>;

		for (const name of Object.keys(Levels) as Name[]) {
			ModelLibrary.loadRemote(files[name].file).then(bytes => context.decodeAudioData(bytes.slice(0)))
				.then(buffer => this.clips.set(name, buffer)).catch(error => console.error(`No sound ${name}`, error));
		}
	}

	private play(context: AudioContext, name: Name, level: number, rate: number = 1): void {
		const buffer = this.clips.get(name);

		if (!buffer) {
			return;
		}

		const source = context.createBufferSource();
		const gain = context.createGain();

		source.buffer = buffer;
		source.playbackRate.value = rate;
		gain.gain.value = level * Levels[name];
		source.connect(gain).connect(this.loudness);
		source.onended = (): void => gain.disconnect();
		source.start();
	}

	private setLoop(context: AudioContext, kind: keyof typeof Loops, level: number, rate: number): void {
		const buffer = this.clips.get(Loops[kind]);

		if (!buffer) {
			return;
		}

		if (!this.loops.has(kind)) {
			const made = {source: context.createBufferSource(), gain: context.createGain()};

			made.source.buffer = buffer;
			made.source.loop = true;
			made.gain.gain.value = 0;
			made.source.connect(made.gain).connect(this.loudness);
			made.source.start();
			this.loops.set(kind, made);
		}

		const {source, gain} = this.loops.get(kind);

		gain.gain.setTargetAtTime(level * Levels[Loops[kind]], context.currentTime, 0.06);
		source.playbackRate.setTargetAtTime(rate, context.currentTime, 0.04);
	}

	/** One frame. `switches`: meters along the line */
	public update(
		train: Pick<TrainLine, 'state' | 'spec' | 'doors' | 'facing'>, {isAboard, away}: {isAboard: boolean; away: number},
		switches: Iterable<number>, seconds: number
	): void {
		const {speed, distance} = train.state;
		const {opened, closed} = train.doors;
		const sound = stepTrainSound(this.state, speed, seconds, {root: Made});
		const axles = trainAxles(train.spec);
		// counted along the line whichever way it goes: `rail` wants the end that is ahead on the way out
		const clacks = trainJoints(this.before, distance, speed, Array.from(switches, at => ({at})), {axles, count: this.clacks});
		const graph = this.getGraph();
		const heard = this.heard ?? {opened, closed};

		this.state = sound;
		this.before = distance;
		this.clacks += clacks.length;
		this.heard = {opened, closed};

		if (graph && isAboard !== this.isInside) {
			this.isInside = isAboard;
			graph.muffle(isAboard ? World : 0);
		}

		if (!graph || !isAboard && away > Near && !this.isAsked) {
			return;
		}

		const {context} = graph;

		if (!this.isAsked) {
			this.load(context);
			this.wall = context.createBiquadFilter();
			this.wall.type = 'lowpass';
			this.loudness = context.createGain();
			this.loudness.gain.value = 0;
			this.loudness.connect(this.wall).connect(graph.direct);
		}

		// with the doors open one hears out, and in
		const isOut = !isAboard || !train.doors.isShut;

		this.wall.frequency.setTargetAtTime(isOut ? Open : Wall, context.currentTime, 0.25);
		this.loudness.gain.setTargetAtTime(isAboard ? 1 : getLoudness(away), context.currentTime, 0.08);
		this.setLoop(context, 'roll', sound.roll, 0.75 + 0.4 * Math.min(1, sound.speed / 20));
		this.setLoop(context, 'motor', sound.motor, sound.hz / Made);
		this.setLoop(context, 'brake', sound.brake, 1);
		clacks.forEach(({gain, rate}) => this.play(context, 'rail_clack', gain, rate));

		if (opened > heard.opened) {
			this.play(context, 'rail_door_open', 1);
		}

		if (closed > heard.closed) {
			this.play(context, 'rail_door_close', 1);
		}
	}
}
