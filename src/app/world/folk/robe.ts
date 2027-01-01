import characters from "../people/characters";
import {openPerson} from "../people/modelPeople";
import {fitOutfit} from "../people/outfit";
import {paint} from "../people/readPerson";
import type {Opened} from "../people/neighbour";
import type {Costume} from "../people/Cast";

/** Its pictures are flat: as small as they are */
const PictureSize = 64;

/** The robe of the monks and of those who chant (#1194, meshmoor tools/people/robe.py) */
export const loadRobe = (): Promise<Opened> => openPerson(characters.robe, PictureSize);

const toLinear = (hex: string): number[] => [1, 3, 5].map(i => {
	const c = parseInt(hex.slice(i, i + 2), 16) / 255;

	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** On a body with these bones. Its color, and that of the cloth over one shoulder; without the second there is none */
export default function wearRobe({person, bitmaps: [picture, relief, surface]}: Opened, bones: PartmoorPerson['bones'], [robe, kasaya]: string[]): Costume {
	const [mesh, ...farther] = person.levels.map((level, i) => {
		const parts = person.parts[i];
		const dyed = paint(level, parts, {robe: toLinear(robe), collar: toLinear(robe), ...kasaya ? {kasaya: toLinear(kasaya)} : {}});
		const fitted = fitOutfit(dyed, person.bones, bones, 0);
		const [from, to] = parts.kasaya;

		// a light fold of cloth, not what the raincoat was: see StuffOf in readPerson.ts
		return kasaya ? fitted : {...fitted, indices: fitted.indices.filter(v => v < from || v >= to)};
	});

	return {mesh, farther, picture, relief, surface};
}
