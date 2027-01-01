import * as config from "~/resources/config.json";

// Which sea there is (#1293): `sea` of src/resources/config.json has the numbers of a few, `state` names the one of the game.
// Winds and swell as a weather report has them: m/s, km, meters, seconds, and the degrees they come from

export interface SeaSettings {
	on: boolean;
	state: string;
	/** Meters: no sea is higher than this (its highest third), or nobody could go into it */
	most: number;
	states: Record<string, PartmoorSeaState>;
}

export const SeaConfig = (config as unknown as {sea: SeaSettings}).sea;

/** `?sea=calm` and `?sea=big` ask for another sea, `?sea=off` for a flat one, `?sea=big,light` for the waves a phone has. Null: flat */
export function chooseSea(search: string, {on, state, states, most}: SeaSettings): {state: PartmoorSeaState; isLight: boolean} | null {
	const asked = new URLSearchParams(search).get('sea')?.split(',') ?? [];

	if (!on || asked.includes('off')) {
		return null;
	}

	return {state: {...states[asked.find(name => name in states) ?? state], most}, isLight: asked.includes('light')};
}
