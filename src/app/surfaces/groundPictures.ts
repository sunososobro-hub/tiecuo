// How many pixels wide the pictures of the ground are kept on each class of device (#1464). The numbers are `groundPictures` in
// src/resources/config.json, see docs/tuning.md. Twice as wide is four times the memory, for every picture of the set
import * as all from "~/resources/config.json";
import type {DeviceClass} from "~/app/device";

/** land: what the terrain is mixed from. paving: everything that is laid on it, some seventy pictures */
export type GroundPictureSet = 'land' | 'paving';
export type GroundPictureSizes = Record<GroundPictureSet, Record<DeviceClass, number>>;

/** What a graphics card halves without a rest. Most files are 512 wide: 1024 gains nothing until they are wider */
export const Widths = [128, 256, 512, 1024];

const Plain: GroundPictureSizes = {
	land: {weak: 256, medium: 512, computer: 512},
	paving: {weak: 256, medium: 256, computer: 512}
};

/** Anything that is no width of `Widths` is as it would be without a line in the file */
export function readGroundPictures(told: any): GroundPictureSizes {
	const read = <K extends string>(set: any, plain: Record<K, number>): Record<K, number> => Object.fromEntries(
		Object.entries<number>(plain).map(([name, width]) => [name, Widths.includes(set?.[name]) ? set[name] : width])
	) as Record<K, number>;

	return {land: read(told?.land, Plain.land), paving: read(told?.paving, Plain.paving)};
}

export const GroundPictures: GroundPictureSizes = readGroundPictures((all as any).groundPictures);
