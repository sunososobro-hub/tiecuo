import getMapmoor from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {DitchFlag, ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";

/** By the number of the picture. What is an occupant says mapmoor, so a new one there needs nothing here but its picture */
let byPicture: Map<number, string> = null;

/**
 * What takes up room on the ground, out of the picture and the V of a triangle there; null for plain ground (mapmoor#102).
 * The flat strip of a ditch has the picture of all water, whose V is 0 to 1 elsewhere
 */
export default function getOccupant(picture: number, v: number = 0): string | null {
	byPicture ??= new Map(Object.entries(MaterialNumbers)
		.map(([material, number]): [number, string] => [number, getMapmoor().getOccupant(material)])
		.filter(([, occupant]) => occupant !== null));

	return picture === ShoreNumbers.shore && v >= DitchFlag ? 'ditch' : byPicture.get(picture) ?? null;
}
