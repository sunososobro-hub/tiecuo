// The multipliers of "materials" in config.json (docs/tuning.md) as numbers of the shaders. 1 leaves a material as it is
import {uniform} from 'three/tsl';
import {Materials} from "~/lib/game/tuning";

type Scales = {[G in keyof typeof Materials]: Record<keyof typeof Materials[G], any>};

export const MaterialScale = Object.fromEntries(Object.entries(Materials).map(([group, values]) => [
	group, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, uniform(value)]))
])) as Scales;

/** The list may arrive after the materials were made: call before drawing */
export function updateMaterialScale(): void {
	for (const [group, values] of Object.entries(Materials)) {
		for (const [name, value] of Object.entries(values)) {
			(MaterialScale as any)[group][name].value = value;
		}
	}
}
