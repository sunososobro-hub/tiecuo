import MathUtils from "~/lib/math/MathUtils";
import {fitPodium, getTextureFile, LandmarkFiles, Site, stand, Tower} from "~/app/world/landmarks/taipei101";

// Every building with a model of its own, at its real place: Taipei 101 (#462, taipei101.ts) and the first three after
// it (#466, #468, #469). All are encrypted the same way, with the same key

export interface Landmark {
	files: {near: string; far: string};
	center: {lat: number; lon: number};
	/** The map's own buildings with their middle in here give way */
	site: {south: number; north: number; west: number; east: number};
	/** Turns the model (Y up, meters) to the map's x north, y up, z east, with its middle over `center` */
	stand: (position: Float32Array, normal: Float32Array, indices: Uint32Array) => {position: Float32Array; normal: Float32Array};
	/** The encrypted picture of a material which has none inside the model, or null: a plain color */
	getPicture: (imageURI: string | undefined, material: string | undefined) => string | null;
	/** Rails are pictures with holes in them */
	cutsHoles?: boolean;
}

/**
 * These files are drawn with their origin on the ground at the middle, +X east and +Z south, fronts already the right
 * way: only the axes are swapped
 */
export function standAsDrawn(position: Float32Array, normal: Float32Array): {position: Float32Array; normal: Float32Array} {
	const turn = (from: Float32Array): Float32Array => {
		const to = new Float32Array(from.length);

		for (let i = 0; i < from.length; i += 3) {
			to[i] = -from[i + 2];
			to[i + 1] = from[i + 1];
			to[i + 2] = from[i];
		}

		return to;
	};

	return {position: turn(position), normal: turn(normal)};
}

/** Turns what stands as drawn to the right by so many degrees, seen from above */
export function turnRight(standing: {position: Float32Array; normal: Float32Array}, degrees: number): {position: Float32Array; normal: Float32Array} {
	const [c, s] = [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];

	for (const a of [standing.position, standing.normal]) {
		for (let i = 0; i < a.length; i += 3) {
			[a[i], a[i + 2]] = [a[i] * c - a[i + 2] * s, a[i] * s + a[i + 2] * c];
		}
	}

	return standing;
}

/** A picture beside the model, `tex/<name>.webp` */
export function getPictureBeside(imageURI: string | undefined): string | null {
	const name = imageURI?.match(/^(?:\.\/)?tex\/([\w-]+)\.webp$/)?.[1];

	return name ? `landmarks-enc/tex/${name}.webp.enc` : null;
}

/** A building of `east` by `north` meters around its middle, turned to the right by `turn` degrees */
const drawn = (name: string, lat: number, lon: number, east: number, north: number, turn: number = 0): Landmark => {
	const dLat = north / 2 / 110800;
	const dLon = east / 2 / (111320 * Math.cos(lat * Math.PI / 180));

	return {
		files: {near: `landmarks-enc/${name}.glb.enc`, far: `landmarks-enc/${name}_far.glb.enc`},
		center: {lat, lon},
		site: {south: lat - dLat, north: lat + dLat, west: lon - dLon, east: lon + dLon},
		stand: (position, normal) => turnRight(standAsDrawn(position, normal), turn),
		getPicture: getPictureBeside,
		cutsHoles: true
	};
};

export const Landmarks: Landmark[] = [
	{
		files: LandmarkFiles,
		center: Tower,
		site: Site,
		stand: (position, normal, indices): ReturnType<typeof stand> => {
			const standing = stand(position, normal);

			fitPodium(standing, indices);

			return standing;
		},
		getPicture: (imageURI, material): string | null => {
			const name = `${imageURI ?? ''} ${material ?? ''}`.match(/glass|metal|stone/i)?.[0].toLowerCase();

			return name ? getTextureFile(name as 'glass') : null;
		}
	},
	// The first two: centers from public coordinates, not on a road, not yet laid over the building outlines.
	// 中正紀念堂 (楊卓成), front west: the middle of the model is a little west of the hall because of its stairs
	drawn('cks_memorial_hall', 25.03444, 121.52160, 130, 115),
	// 國父紀念館 (王大閎), front south
	drawn('sun_yat_sen_memorial_hall', 25.04001, 121.56022, 103, 103),
	// 圓山大飯店 (楊卓成), front south-southwest: over its outline on the map (OSM way 25202548), it stood on the roads
	// 140 m south of there (#509)
	drawn('grand_hotel', 25.07865, 121.5263, 124, 80, 21.7)
];

/** `x` north and `z` east, in Mercator meters */
export function isOnLandmarkSite(x: number, z: number): boolean {
	const {lat, lon} = MathUtils.meters2degrees(x, z);

	return Landmarks.some(({site}) => lat > site.south && lat < site.north && lon > site.west && lon < site.east);
}
