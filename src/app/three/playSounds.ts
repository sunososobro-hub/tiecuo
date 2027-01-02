import ModelLibrary from "~/app/world/ModelLibrary";
import type ControlsSystem from "~/app/systems/ControlsSystem";

export interface PlaySound {
	path: string;
	volume: number;
	rate: number;
}

const buffers: Map<string, AudioBuffer> = new Map();

/** A sound of the library, `after` seconds from now; silent until the first tap of the page, and nothing waits for it */
export default function playSound(controls: ControlsSystem, {path, volume, rate}: PlaySound, after: number = 0): void {
	const graph = controls.soundGraph;

	if (!graph) {
		return;
	}

	const play = (buffer: AudioBuffer): void => {
		const source = graph.context.createBufferSource();
		const gain = graph.context.createGain();

		source.buffer = buffer;
		source.playbackRate.value = rate;
		gain.gain.value = volume;
		source.connect(gain).connect(graph.out);
		source.start(graph.context.currentTime + after);
	};

	if (buffers.has(path)) {
		play(buffers.get(path));
		return;
	}

	ModelLibrary.loadRemote(path)
		.then(bytes => graph.context.decodeAudioData(bytes.slice(0)))
		.then(buffer => {
			buffers.set(path, buffer);
			play(buffer);
		})
		.catch(e => console.error(`No sound ${path}`, e));
}
