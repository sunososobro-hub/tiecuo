import type {LightKey} from "~/lib/game/tuning";

/** How much of partmoor's light from all around is left, per height of the sun (issue #296: after sunset it has to get dark, not only blue) */
const AllAround: Record<number, number> = {[-3]: 0.7, [-8]: 0.42, [-14]: 0.36};
/** Moonlight, dimmer than partmoor's: it still shows where one walks and who stands there */
const Moon = [0.25, 0.34, 0.54];

export interface LightTable {
	/** partmoor's rows, one per height of the sun, with what the config changes in them */
	keys: Record<string, any>[];
	moon: number[];
	/** Works both out again, in the same arrays: `outdoor` reads them in every frame, so a config that comes late still counts (#448) */
	set(over: LightKey[], moonPower: number): void;
}

/** @param usual partmoor's OUTDOOR_KEYS */
export default function createLightTable(usual: readonly {el: number; fill: number[]}[]): LightTable {
	const keys: LightTable['keys'] = [];
	const moon: number[] = [];

	return {
		keys,
		moon,
		set(over, moonPower): void {
			usual.forEach((key, i) => {
				const merged = {...key, ...over.find(({el}) => el === key.el)};

				keys[i] = {...merged, fill: merged.fill.map(v => v * (AllAround[key.el] ?? 1))};
			});
			Moon.forEach((v, i) => moon[i] = v * moonPower);
		}
	};
}
