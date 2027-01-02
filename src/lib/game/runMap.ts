// What the two maps show of 「跑山計分」 (#1442), and where one chooses a way on the big one. The game hands it in, the maps read it. No drawing
import type {Spot} from "./run";

export interface RunMap {
	/** The way, map units, and its two ends; null while there is none */
	points: readonly [number, number][] | null;
	/** Where one left it, map units; null on the way */
	back: {x: number; z: number} | null;
}

export type Plan = {points: [number, number][]; metres: number} | {problem: string};

export interface RunPicker {
	/** The way between two places, or why there is none */
	plan(from: Spot, to: Spot): Promise<Plan>;
	/** Off it goes, on what was planned last */
	start(): void;
	/** The map was closed without */
	close(): void;
}

let shown: RunMap | null = null;
let picker: RunPicker | null = null;
const listeners: Set<(isPicking: boolean) => void> = new Set();

export const getRunMap = (): RunMap | null => shown;

export function setRunMap(map: RunMap | null): void {
	shown = map;
}

export const getRunPicker = (): RunPicker | null => picker;

/** Opens the big map for choosing, null closes it */
export function setRunPicker(one: RunPicker | null): void {
	picker = one;
	listeners.forEach(listener => listener(one !== null));
}

export function onRunPicker(listener: (isPicking: boolean) => void): () => void {
	listeners.add(listener);
	listener(picker !== null);

	return () => {
		listeners.delete(listener);
	};
}
