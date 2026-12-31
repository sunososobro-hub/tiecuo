import ModelLibrary from "~/app/world/ModelLibrary";
import {applyCarSockets, Axle} from "~/lib/game/cars";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";

const Folder = 'styles/modern/realistic/vehicles/cars/';
/** These are older than that folder: one up */
const OlderFolder = 'styles/modern/realistic/vehicles/';
const OlderNames = ['pickup_body', 'offroad_wheel'];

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

/**
 * Only the far version has a copy in the game, for when the library cannot be reached: all of them would be 100 MB
 * @param name body or wheel in `lib/game/cars.ts`
 */
export default async function loadCarModel(name: string, level: CarLevel): Promise<GLBGeometry> {
	const folder = OlderNames.includes(name) ? OlderFolder : Folder;

	const model = parseGLB(await ModelLibrary.loadRemote(`${folder}${name}${Endings[level]}.glb`, level !== CarLevel.Far));

	// before anyone draws it: its size and wheels are its own (#525)
	applyCarSockets(name, model.sockets);

	return model;
}
