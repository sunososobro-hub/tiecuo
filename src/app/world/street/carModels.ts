import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";

const Folder = 'styles/modern/realistic/vehicles/cars/';
/** Commit of the library that has every file named in `lib/game/cars.ts` */
const CarsRef = '6df33ad4b54bb18c2cdbfbb0cd473d576ee07ef7';

/** The same car for close by, for the street, and for far away */
export enum CarLevel {
	Near,
	Mid,
	Far
}

const Endings = ['', '_mid', '_far'];

/** @param name body or wheel in `lib/game/cars.ts` */
export default async function loadCarModel(name: string, level: CarLevel): Promise<GLBGeometry> {
	return parseGLB(await ModelLibrary.loadRemote(`${Folder}${name}${Endings[level]}.glb`, CarsRef));
}
