import ModelLibrary from "~/app/world/ModelLibrary";
import {soundFiles} from "~/street/sounds.js";
import {EngineState, EngineVoice, stepEngine, stepScooterMix} from "~/lib/game/engineSound";

// The truck and car sounds (#539). partmoor's `sound` cannot fade one of its own sounds into another,
// so the nodes are made here and lead into its master: the total volume and the mute button count for them too

/** How loud each is made, dB: the files were each brought to their own peak, so they are levelled here by what is in them */
const Levels = {
	truck_start: -21, truck_idle_loop: -25, truck_rev: -20, truck_drive_loop: -21, truck_slowdown: -22, truck_stop_clunk: -20,
	scooter_start: -23, scooter_idle_loop: -26, scooter_drive_loop: -25, scooter_stop: -24,
	door_clunk_1: -20, door_clunk_2: -20, tire_screech: -18, crash_guardrail: -16, crash_heavy: -14
};

type Name = keyof typeof Levels;
const ScooterFiles: Name[] = ['scooter_start', 'scooter_idle_loop', 'scooter_drive_loop', 'scooter_stop'];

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
	const overlap = isLoop ? Math.floor(Math.min(raw.sampleRate * 0.15, (to - from) / 3)) : 0;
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
	private scooterLoading: boolean = false;
	private scooter: boolean = false;
	private scooterStarted: boolean = false;
	private scooterRpm: number = 0;
	private scooterIdle: Playing = null;
	private scooterDrive: Playing = null;
	private state: EngineState = null;
	private playing: Playing = null;
	private driving: boolean = false;
	private screechWait: number = 0;
	private skid: Playing = null;

	public constructor(private readonly getGraph: () => {context: AudioContext; out: AudioNode}) {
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

	/** Load shared vehicle sounds. Scooter loops are loaded only on first ride to save memory. */
	public prepare(): void {
		const graph = this.getGraph();

		if (graph && !this.loading) {
			this.loading = true;
			void this.load(graph.context, (Object.keys(Levels) as Name[]).filter(name => !ScooterFiles.includes(name)));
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
			source.connect(gain).connect(graph.out);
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
		source.connect(gain).connect(graph.out);
		source.onended = (): void => gain.disconnect();
		source.start(graph.context.currentTime + after);
	}

	private fadeOut(): void {
		if (!this.playing) {
			return;
		}

		const {source, gain, level} = this.playing;
		const now = source.context.currentTime;

		gain.gain.cancelScheduledValues(now);
		gain.gain.setValueCurveAtTime(curve(level, false), now, Fade);
		source.onended = (): void => gain.disconnect();
		source.stop(now + Fade);
		this.playing = null;
	}

	private fadeIn(voice: EngineVoice): void {
		const graph = this.getGraph();
		const clip = this.clips.get(voice);

		if (!graph || !clip) {
			return;
		}

		this.fadeOut();

		const source = graph.context.createBufferSource();
		const gain = graph.context.createGain();

		source.buffer = clip.buffer;
		source.loop = voice.endsWith('_loop');
		gain.gain.value = 0;
		gain.gain.setValueCurveAtTime(curve(clip.gain, true), graph.context.currentTime, Fade);
		source.connect(gain).connect(graph.out);
		source.start();
		this.playing = {source, gain, level: clip.gain};
	}

	private startScooterLoop(name: Name): Playing {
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
		source.connect(gain).connect(graph.out);
		source.start();
		return {source, gain, level: clip.gain};
	}

	private stopScooterLoop(playing: Playing): void {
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

	private updateScooter(seconds: number, speed: number, throttle: number, handbrake: boolean, maxSpeed: number): void {
		const graph = this.getGraph();

		if (!graph) {
			return;
		}

		if (!this.scooterLoading) {
			this.scooterLoading = true;
			void this.load(graph.context, ScooterFiles);
		}

		const mix = stepScooterMix(this.scooterRpm, {speed, throttle, handbrake}, maxSpeed, seconds);

		this.scooterRpm = mix.rpm;

		if (!this.scooterStarted && (this.clips.has('scooter_idle_loop') || this.clips.has('scooter_drive_loop'))) {
			this.scooterStarted = true;
			this.shot('scooter_start');
		}

		this.scooterIdle = this.scooterIdle ?? this.startScooterLoop('scooter_idle_loop');
		this.scooterDrive = this.scooterDrive ?? this.startScooterLoop('scooter_drive_loop');

		const set = (playing: Playing, gain: number, rate: number): void => {
			if (!playing) {
				return;
			}

			const now = playing.source.context.currentTime;

			playing.gain.gain.setTargetAtTime(playing.level * gain, now, 0.08);
			playing.source.playbackRate.setTargetAtTime(rate, now, 0.08);
		};

		// If just one recording arrived it still follows the throttle, instead of fading to silence.
		set(this.scooterIdle, this.scooterDrive ? mix.idleGain : 0.8, mix.idleRate);
		set(this.scooterDrive, this.scooterIdle ? mix.driveGain : 0.8, mix.driveRate);
	}

	/** Into a truck/car or onto a scooter. The scooter has no door clunk or gear shifts. */
	public start(scooter: boolean = false): void {
		this.driving = true;
		this.scooter = scooter;
		this.scooterStarted = false;
		this.scooterRpm = 0;
		this.state = {voice: 'truck_start', age: 0};
		this.prepare();
	}

	public stop(isGettingOut: boolean): void {
		if (!this.driving) {
			return;
		}

		this.driving = false;
		this.fadeOut();

		if (this.scooter) {
			this.stopScooterLoop(this.scooterIdle);
			this.stopScooterLoop(this.scooterDrive);
			this.scooterIdle = null;
			this.scooterDrive = null;

			if (isGettingOut && this.scooterStarted) {
				this.shot('scooter_stop');
			}

			return;
		}

		if (isGettingOut) {
			this.shot('truck_stop_clunk');
			this.shot('door_clunk_2', 0.35);
		}
	}

	public update(seconds: number, speed: number, throttle: number, handbrake: boolean, maxSpeed: number): void {
		if (!this.driving) {
			return;
		}

		this.screechWait -= seconds;

		if (this.scooter) {
			this.updateScooter(seconds, speed, throttle, handbrake, maxSpeed);
		} else {
			this.updateTruck(seconds, speed, throttle, handbrake, maxSpeed);
		}

		const isHardBraking = (handbrake || throttle * speed < -0.5 * Math.abs(speed)) && Math.abs(speed) > 8 && !this.skid;

		if (isHardBraking && this.screechWait <= 0) {
			this.screechWait = 2;
			this.shot('tire_screech');
		}
	}

	private updateTruck(seconds: number, speed: number, throttle: number, handbrake: boolean, maxSpeed: number): void {
		// The first files are still on their way.
		if (!this.clips.has('truck_start') || !this.clips.has('truck_idle_loop')) {
			return;
		}

		if (!this.playing) {
			this.shot('door_clunk_1');
			this.fadeIn(this.state.voice);
		}

		const length = this.clips.get(this.state.voice)?.buffer.duration ?? 0;
		const next = stepEngine(this.state, {speed, throttle, handbrake}, maxSpeed, seconds, length - Fade);

		if (next.voice !== this.state.voice) {
			this.fadeIn(next.voice);
		}

		this.state = next;

		if (this.playing) {
			const rate = next.voice === 'truck_drive_loop' ? 0.85 + 0.35 * Math.min(1, Math.abs(speed) / (maxSpeed || 1)) : 1;

			this.playing.source.playbackRate.setTargetAtTime(rate, this.playing.source.context.currentTime, 0.1);
		}
	}
}

/** Half a sine: two of these crossed keep the loudness even */
function curve(level: number, up: boolean): Float32Array {
	return Float32Array.from({length: 16}, (_, i) => level * Math.sin((up ? i : 15 - i) / 15 * Math.PI / 2));
}
