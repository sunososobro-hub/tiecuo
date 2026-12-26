import ModelLibrary from "~/app/world/ModelLibrary";
import {Axle} from "~/lib/game/cars";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";

const Folder = 'styles/modern/realistic/vehicles/cars/';
/** Commit of the library that has every file named in `lib/game/cars.ts` */
const CarsRef = '6ead2cc8eb98c87d2918608b3b8f50a38929fde3';

/** What has the second paint of `Paint` in `lib/game/cars.ts`: names of materials in the library */
export const AccentNames = ['Accent', 'Canvas', 'Box'];

/** The same car for close by, for the street, and for far away */
export enum CarLevel {
	Near,
	Mid,
	Far
}

const Endings = ['', '_mid', '_far'];

/** Where the wheels of an axle are, and which ones are turned half round: their good side is out, the outer one of two shows its hollow side */
export function getWheels({at: [x, y, z], inner}: Axle): {at: [number, number, number]; isTurned: boolean}[] {
	return [1, -1].flatMap(side => [
		{at: [x * side, y, z] as [number, number, number], isTurned: (side < 0) !== (inner !== undefined)},
		...(inner === undefined ? [] : [{at: [inner * side, y, z] as [number, number, number], isTurned: side < 0}])
	]);
}

/** @param name body or wheel in `lib/game/cars.ts` */
export default async function loadCarModel(name: string, level: CarLevel): Promise<GLBGeometry> {
	return parseGLB(await ModelLibrary.loadRemote(`${Folder}${name}${Endings[level]}.glb`, CarsRef));
}
