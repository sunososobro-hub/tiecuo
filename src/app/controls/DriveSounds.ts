import ModelLibrary from "~/app/world/ModelLibrary";
import {soundFiles} from "~/street/sounds.js";
import {cabinMuffle, EngineFrame, EngineKind, GearedState, rideBuzz, stepGearedMix, stepMotoMix, stepScooterMix} from "~/lib/game/engineSound";

// Vehicle engine sounds (#539, #570). partmoor's `sound` cannot fade one of its own sounds into another,
// so the nodes are made here and lead into its master: the total volume and the mute button count for them too

/** How loud each is made, dB: the files were each brought to their own peak, so they are levelled here by what is in them */
const Levels = {
	truck_start: -21, truck_idle_loop: -25, truck_drive_loop: -21, truck_stop_clunk: -20,
	scooter_start: -23, scooter_idle_loop: -26, scooter_drive_loop: -25, scooter_stop: -24,
	// 估：not heard yet, only measured (#1335)
	sportbike_start: -22, sportbike_idle_loop: -26, sportbike_low_loop: -24, sportbike_mid_loop: -22, sportbike_high_loop: -20,
	sportbike_blip: -23, sportbike_overrun: -22,
	car_start: -23, car_idle_loop: -27, car_drive_loop: -24, car_stop: -25,
	door_clunk_1: -20, door_clunk_2: -20, tire_screech: -18, crash_guardrail: -16, crash_heavy: -14
};

type Name = keyof typeof Levels;
/** `loops` from the slowest to the fastest, as the mix of `lib/game/engineSound.ts` has them. `once`: in the middle of the ride */
const EngineFiles: Record<EngineKind, {start: Name; loops: Name[]; stop?: Name; once?: Name[]}> = {
	scooter: {start: 'scooter_start', loops: ['scooter_idle_loop', 'scooter_drive_loop'], stop: 'scooter_stop'},
	car: {start: 'car_start', loops: ['car_idle_loop', 'car_drive_loop'], stop: 'car_stop'},
	truck: {start: 'truck_start', loops: ['truck_idle_loop', 'truck_drive_loop'], stop: 'truck_stop_clunk'},
	moto: {
		start: 'sportbike_start', loops: ['sportbike_idle_loop', 'sportbike_low_loop', 'sportbike_mid_loop', 'sportbike_high_loop'],
		once: ['sportbike_blip', 'sportbike_overrun']
	}
};
const hasDoors = (kind: EngineKind): boolean => kind === 'car' || kind === 'truck';
/** 估：seconds between two bangs of the exhaust or two touches of the throttle going down the gears */
const OnceWait = 0.7;
const SharedFiles: Name[] = ['door_clunk_1', 'door_clunk_2', 'tire_screech', 'crash_guardrail', 'crash_heavy'];

/** The sound of the walking game. What leads into `direct` stays clear while `muffle` dulls everything else (#570) */
export interface SoundGraph {
	context: AudioContext;
	out: AudioNode;
	direct: AudioNode;
	muffle(amount: number): void;
	/** The mute button is on */
	quiet: boolean;
}

/** Seconds one engine sound fades into the next */
const Fade = 0.3;

interface Clip {
	buffer: AudioBuffer;
	gain: number;
}

interface Playing {
	source: AudioBufferSourceNode;
	gain: GainNode;
	level: number;
}

/** Loudness of 50 ms pieces */
function measure(data: Float32Array, step: number): number[] {
	const result: number[] = [];

	for (let i = 0; i < data.length; i += step) {
		let sum = 0;
		const end = Math.min(data.length, i + step);

		for (let j = i; j < end; j++) {
			sum += data[j] * data[j];
		}

		result.push(Math.sqrt(sum / (end - i)));
	}

	return result;
}

/** Cuts the near silent ends off; a loop gets its end faded into its start, so that it goes round without a seam */
function prepare(context: AudioContext, raw: AudioBuffer, name: Name): Clip {
	const data = raw.getChannelData(0);
	const step = Math.round(raw.sampleRate * 0.05);
	const pieces = measure(data, step);
	const loud = pieces.slice().sort((a, b) => a - b)[Math.floor(pieces.length * 0.7)];
	const first = Math.max(0, pieces.findIndex(piece => piece > loud * 0.15));
	let last = pieces.length - 1;

	while (last > first && pieces[last] <= loud * 0.15) {
		--last;
	}

	const isLoop = name.endsWith('_loop');
	const from = isLoop ? 0 : first * step;
	const to = isLoop ? data.length : Math.min(data.length, (last + 1) * step);
	// those of the motorcycle go round without a seam already
	const overlap = isLoop && !name.startsWith('sportbike') ? Math.floor(Math.min(raw.sampleRate * 0.15, (to - from) / 3)) : 0;
	const buffer = context.createBuffer(1, to - from - overlap, raw.sampleRate);
	const out = buffer.getChannelData(0);

	out.set(data.subarray(from, from + out.length));

	for (let i = 0; i < overlap; i++) {
		const t = i / overlap * Math.PI / 2;

		out[i] = data[i] * Math.sin(t) + data[out.length + i] * Math.cos(t);
	}

	return {buffer, gain: Math.min(2, 10 ** (Levels[name] / 20) / (loud || 1))};
}

export default class DriveSounds {
	private readonly clips: Map<Name, Clip> = new Map();
	private loading: boolean = false;
	private readonly engineLoading: Set<EngineKind> = new Set();
	private readonly engineReady: Set<EngineKind> = new Set();
	private engine: EngineKind = 'car';
	private engineStarted: boolean = false;
	private engineState: GearedState = {rpm: 0, gear: 0, shift: 0};
	/** One for each of the loops of the engine, null where it has not come */
	private engineLoops: Playing[] = [];
	private onceWait: number = 0;
	private driving: boolean = false;
	private screechWait: number = 0;
	private skid: Playing = null;

	public constructor(private readonly getGraph: () => SoundGraph) {
	}

	private async load(context: AudioContext, names: Name[]): Promise<void> {
		const files = soundFiles() as Record<string, {file: string}>;

		await Promise.all(names.map(async name => {
			try {
				const bytes = await ModelLibrary.loadRemote(files[name].file);
				this.clips.set(name, prepare(context, await context.decodeAudioData(bytes.slice(0)), name));
			} catch (e) {
				console.error(`No sound ${name}`, e);
			}
		}));
	}

	/** Only shared effects are loaded now. Each engine loads on its first ride. */
	public prepare(): void {
		const graph = this.getGraph();

		if (graph && !this.loading) {
			this.loading = true;
			void this.load(graph.context, SharedFiles);
		}
	}

	/** Tyres that slide, for as long as they do (#529) */
	public slide(isOn: boolean): void {
		const graph = this.getGraph();
		const clip = this.clips.get('tire_screech');

		if (isOn && !this.skid && graph && clip) {
			const source = graph.context.createBufferSource();
			const gain = graph.context.createGain();
			const level = clip.gain * 0.8;

			source.buffer = clip.buffer;
			source.loop = true;
			gain.gain.setValueAtTime(0, graph.context.currentTime);
			gain.gain.linearRampToValueAtTime(level, graph.context.currentTime + 0.1);
			source.connect(gain).connect(graph.direct);
			source.start();
			this.skid = {source, gain, level};
		} else if (!isOn && this.skid) {
			const {source, gain} = this.skid;
			const now = source.context.currentTime;

			gain.gain.cancelScheduledValues(now);
			gain.gain.setTargetAtTime(0, now, 0.07);
			source.onended = (): void => gain.disconnect();
			source.stop(now + 0.4);
			this.skid = null;
		}
	}

	/** Once, over whatever else is heard. `level` and `rate` are times the usual */
	public shot(name: Name, after: number = 0, level: number = 1, rate: number = 1): void {
		const graph = this.getGraph();
		const clip = this.clips.get(name);

		if (!graph || !clip) {
			return;
		}

		const source = graph.context.createBufferSource();
		const gain = graph.context.createGain();

		source.buffer = clip.buffer;
		source.playbackRate.value = rate;
		gain.gain.value = clip.gain * level;
		source.connect(gain).connect(graph.direct);
		source.onended = (): void => gain.disconnect();
		source.start(graph.context.currentTime + after);
	}

	/** Shakes the phone, where it can (iPhones cannot) */
	public buzz(event: 'start' | 'crash'): void {
		const pattern = rideBuzz(this.engine, event, this.getGraph()?.quiet ?? true);

		if (pattern && typeof navigator.vibrate === 'function') {
			navigator.vibrate(pattern);
		}
	}

	private startEngineLoop(name: Name): Playing {
		const graph = this.getGraph();
		const clip = this.clips.get(name);

		if (!graph || !clip) {
			return null;
		}

		const source = graph.context.createBufferSource();
		const gain = graph.context.createGain();

		source.buffer = clip.buffer;
		source.loop = true;
		gain.gain.value = 0;
		source.connect(gain).connect(graph.direct);
		source.start();
		return {source, gain, level: clip.gain};
	}

	private stopEngineLoop(playing: Playing): void {
		if (!playing) {
			return;
		}

		const {source, gain} = playing;
		const now = source.context.currentTime;

		gain.gain.cancelScheduledValues(now);
		gain.gain.setTargetAtTime(0, now, 0.05);
		source.onended = (): void => gain.disconnect();
		source.stop(now + Fade);
	}

	/** How fast the engine turns, 0 standing to 1 at the red line: for the dials too, so also where nothing can be heard */
	public get revs(): number {
		return this.driving ? this.engineState.rpm : 0;
	}

	/** The engine goes on by a frame: how loud and how fast each of its loops is now, and what is heard once */
	private stepEngine(seconds: number, frame: EngineFrame, maxSpeed: number): {loops: {gain: number; rate: number}[]; shot?: 'blip' | 'overrun'} {
		if (this.engine === 'moto') {
			const mix = stepMotoMix(this.engineState, frame, maxSpeed, seconds);

			this.engineState = mix;

			return mix;
		}

		const mix = this.engine === 'scooter' ?
			stepScooterMix(this.engineState.rpm, frame, maxSpeed, seconds) :
			stepGearedMix(this.engineState, frame, maxSpeed, seconds, this.engine);

		this.engineState = {...this.engineState, ...mix};

		return {loops: [{gain: mix.idleGain, rate: mix.idleRate}, {gain: mix.driveGain, rate: mix.driveRate}]};
	}

	private updateEngine(seconds: number, speed: number, throttle: number, handbrake: boolean, maxSpeed: number): void {
		const graph = this.getGraph();
		const {loops, shot} = this.stepEngine(seconds, {speed, throttle, handbrake}, maxSpeed);

		if (!graph) {
			return;
		}

		this.prepare();
		const kind = this.engine;
		graph.muffle(cabinMuffle(kind));
		const files = EngineFiles[kind];

		if (!this.engineLoading.has(kind)) {
			this.engineLoading.add(kind);
			void this.load(graph.context, [files.start, ...files.loops, ...files.once ?? [], files.stop].filter(Boolean)).then(() => this.engineReady.add(kind));
		}

		if (!this.engineReady.has(kind)) {
			return;
		}

		if (!this.engineStarted) {
			this.engineStarted = true;

			if (hasDoors(kind)) {
				this.shot('door_clunk_1');
			}

			this.shot(files.start);
			this.buzz('start');
		}

		this.engineLoops = files.loops.map((name, i) => this.engineLoops[i] ?? this.startEngineLoop(name));

		// If one recording is missing, the remaining layer still follows the throttle.
		const lost = Math.hypot(...loops.map(({gain}, i) => this.engineLoops[i] ? 0 : gain));
		const first = this.engineLoops.findIndex(Boolean);
		// a hand on the throttle of a motorcycle is heard at once
		const ease = kind === 'moto' ? 0.03 : 0.08;

		for (const [i, playing] of this.engineLoops.entries()) {
			if (playing) {
				const now = playing.source.context.currentTime;

				playing.gain.gain.setTargetAtTime(playing.level * Math.hypot(loops[i].gain, i === first ? lost : 0), now, ease);
				playing.source.playbackRate.setTargetAtTime(loops[i].rate, now, ease);
			}
		}

		this.onceWait -= seconds;

		if (shot && this.onceWait <= 0) {
			this.onceWait = OnceWait;
			this.shot(shot === 'blip' ? 'sportbike_blip' : 'sportbike_overrun');
		}
	}

	/** A new engine plays a matching start, idle and running sound. */
	public start(engine: EngineKind = 'car'): void {
		this.stop(false);
		this.engine = engine;
		this.driving = true;
		this.engineStarted = false;
		this.engineState = {rpm: 0, gear: 0, shift: 0};
		this.prepare();
	}

	public stop(isGettingOut: boolean): void {
		if (!this.driving) {
			return;
		}

		this.driving = false;
		this.getGraph()?.muffle(0);
		this.engineLoops.forEach(loop => this.stopEngineLoop(loop));
		this.engineLoops = [];

		if (isGettingOut && this.engineStarted) {
			const {stop} = EngineFiles[this.engine];

			if (stop) {
				this.shot(stop);
			}

			if (hasDoors(this.engine)) {
				this.shot('door_clunk_2', 0.35);
			}
		}
	}

	public update(seconds: number, speed: number, throttle: number, handbrake: boolean, maxSpeed: number): void {
		if (!this.driving) {
			return;
		}

		this.screechWait -= seconds;

		this.updateEngine(seconds, speed, throttle, handbrake, maxSpeed);

		const isHardBraking = (handbrake || throttle * speed < -0.5 * Math.abs(speed)) && Math.abs(speed) > 8 && !this.skid;

		if (isHardBraking && this.screechWait <= 0) {
			this.screechWait = 2;
			this.shot('tire_screech');
		}
	}
}
