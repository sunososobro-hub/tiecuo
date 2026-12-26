import ModelLibrary from "~/app/world/ModelLibrary";
import {Axle} from "~/lib/game/cars";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";

const Folder = 'styles/modern/realistic/vehicles/cars/';
/** These are older than that folder: one up */
const OlderFolder = 'styles/modern/realistic/vehicles/';
const OlderNames = ['pickup_body', 'offroad_wheel'];
/** Commit of the library that has every file named in `lib/game/cars.ts` */
const CarsRef = '34e4ae55b09c5e3fa470fb94c3d125c81145a151';

/** What has the second paint of `Paint` in `lib/game/cars.ts`: names of materials in the library */
export const AccentNames = ['Accent', 'Canvas', 'Box', 'Body', 'Drum'];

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
	const folder = OlderNames.includes(name) ? OlderFolder : Folder;

	return parseGLB(await (ModelLibrary.loadRemote as (path: string, ref?: string) => Promise<ArrayBuffer>).call(ModelLibrary, `${folder}${name}${Endings[level]}.glb`, CarsRef));
}
