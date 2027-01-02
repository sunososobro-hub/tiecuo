import type {LightKey} from "~/lib/game/tuning";
import type {SkyLook} from "~/lib/game/skyTuning";

export interface LightTable {
	/** partmoor's rows, one per height of the sun, with what the config changes in them */
	keys: Record<string, any>[];
	moon: number[];
	/** Works both out again, in the same arrays: `outdoor` reads them in every frame, so a config that comes late still counts (#448) */
	set(over: LightKey[], moonPower: number, night: SkyLook['night']): void;
}

/** @param usual partmoor's OUTDOOR_KEYS */
export default function createLightTable(usual: readonly {el: number; fill: number[]}[]): LightTable {
	const keys: LightTable['keys'] = [];
	const moon: number[] = [];

	return {
		keys,
		moon,
		// the light from all around and the moonlight are dimmer than partmoor's, by the config's numbers (`light.night`)
		set(over, moonPower, night): void {
			usual.forEach((key, i) => {
				const merged = {...key, ...over.find(({el}) => el === key.el)};

				keys[i] = {...merged, fill: merged.fill.map(v => v * (night.fill[key.el] ?? 1))};
			});
			night.moonColor.forEach((v, i) => moon[i] = v * moonPower);
		}
	};
}
