// The player's house in the survival story (#1148, W4): one more lot for the houses made of parts, on open ground, given by
// `home` of outbreak.json. Its rooms, shutter and stairs are those every such house has. Only where it is, no drawing
import MathUtils from "~/lib/math/MathUtils";
import {ArcadeDepth, HouseDepth, HouseDoorway, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import type {OwnLot} from "~/lib/tile-processing/tile3d/hooks";
import type {Outbreak} from "./scenario";

const Zoom = 16;
/** 估：a new game begins so far before the front, metres: in the yard, with the house and the car in sight (W7) */
const DoorstepOut = 9;
/** The middle of the small door along the front, metres to the right as seen from the street */
export const DoorAlong = (HouseDoorway.left + HouseDoorway.right) / 2;

type Home = Outbreak['home'];

export interface HouseFrame {
	/** The middle of the front, Mercator metres north and east */
	x: number;
	z: number;
	/** The way it looks, one long */
	fx: number;
	fz: number;
	/** Map units per metre */
	scale: number;
}

export function getHouseFrame({lat, lon, facing}: Home): HouseFrame {
	const {x, y} = MathUtils.degrees2meters(lat, lon);
	const turn = MathUtils.toRad(facing);

	return {x, z: y, fx: Math.cos(turn), fz: Math.sin(turn), scale: MathUtils.getMercatorScaleFactor(lat)};
}

/** @param out metres before the front, less than 0 inside. @param right as seen from the street */
export const placeAtHouse = ({x, z, fx, fz, scale}: HouseFrame, out: number, right: number = 0): {x: number; z: number} => (
	// as `placeIn` of interiors/partHouse.ts, with sin and cos of its turn for fx and fz
	{x: x + (fz * right + fx * out) * scale, z: z + (-fx * right + fz * out) * scale}
);

/** The other way round: metres before the front, and to the right */
export const findAtHouse = ({x, z, fx, fz, scale}: HouseFrame, at: {x: number; z: number}): {out: number; right: number} => ({
	out: ((at.x - x) * fx + (at.z - z) * fz) / scale, right: ((at.x - x) * fz - (at.z - z) * fx) / scale
});

/** Where somebody stands who is at the shut front door, metres before the front, and how far inside it one is clear of it */
const AtDoor = -ArcadeDepth + 0.65;
const PastDoor = -ArcadeDepth - 1.1;
/** So far round a corner they go, metres */
const Corner = 1.1;

/**
 * The next place on the way from outside to the front door and, when that is open, in (W5)
 * @param along where of the front it goes to while that is shut, metres to the right: they do not all stand in one place
 */
export function getWayIn(frame: HouseFrame, from: {x: number; z: number}, isOpen: boolean, along: number = DoorAlong): {x: number; z: number} {
	const {out, right} = findAtHouse(frame, from);
	const half = HouseWidth / 2;
	const side = right < 0 ? -1 : 1;
	const at = (o: number, r: number): {x: number; z: number} => placeAtHouse(frame, o, r);

	// behind the house: along its back, then along its side, to before the front
	if (out < -HouseDepth && Math.abs(right) < half + Corner * 0.7) {
		return at(Math.min(out, -HouseDepth - 0.6), side * (half + Corner + 0.3));
	}

	if (out < 0.3 && Math.abs(right) > half - 0.15) {
		return at(Corner, side * (Math.abs(right) > half + Corner / 2 ? Math.min(Math.abs(right), half + Corner) : half + Corner));
	}

	if (out >= 0.3 && Math.abs(right) > half - 0.4 && out < 3) {
		return at(Math.max(out, Corner), DoorAlong);
	}

	if (!isOpen) {
		return at(AtDoor, along);
	}

	// straight through the doorway, which is narrow
	return Math.abs(right - DoorAlong) < 0.3 ? at(PastDoor, DoorAlong) : at(AtDoor + 0.1, DoorAlong);
}

/** A place so many metres from the front in one of the directions of `from` */
export const placeTowards = ({x, z, scale}: HouseFrame, way: number, metres: number): {x: number; z: number} => (
	{x: x + Math.cos(MathUtils.toRad(way)) * metres * scale, z: z + Math.sin(MathUtils.toRad(way)) * metres * scale}
);

/** 估：車頭朝路這邊偏，弧度 */
const ParkedTurn = 0.35;

/** Where the car stands when a game begins (W7): clear of the house, so that one drives off without going back and forth. `heading` as atan2(dx, dz) */
export function getParking(home: Home): {x: number; z: number; heading: number} {
	const frame = getHouseFrame(home);
	const {fx, fz} = frame;
	const side = home.car.right < 0 ? -1 : 1;
	const [along, out] = [Math.cos(ParkedTurn) * side, Math.sin(ParkedTurn)];

	return {...placeAtHouse(frame, home.car.out, home.car.right), heading: Math.atan2(fz * along + fx * out, -fx * along + fz * out)};
}

/** The middle of the ground floor: what is `HomeRange` (stash.ts) from here is the house */
export const getHouseMiddle = (frame: HouseFrame): {x: number; z: number} => placeAtHouse(frame, -(ArcadeDepth + HouseDepth) / 2 + 1);

/** Where a new game begins: in front of the door, looking at the house */
export function getDoorstep(home: Home): {lat: number; lon: number; yaw: number} {
	const frame = getHouseFrame(home);
	const {x, z} = placeAtHouse(frame, DoorstepOut, DoorAlong);

	return {...MathUtils.meters2degrees(x, z), yaw: MathUtils.toDeg(Math.atan2(-frame.fz, -frame.fx))};
}

/** The ground that belongs to the house: no tree of the map stands there (W7). Mercator metres north and east */
export function createYard(home: Home): (x: number, z: number) => boolean {
	const frame = getHouseFrame(home);
	const side = HouseWidth / 2 + home.yard;

	return (x, z): boolean => {
		const {out, right} = findAtHouse(frame, {x, z});

		return Math.abs(right) < side && out > -HouseDepth - home.yard && out < home.drive;
	};
}

/** The house as a lot of the tile it stands in; none in all others */
export function getHomeLots(home: Home, tileX: number, tileY: number): OwnLot[] {
	const {x, z, fx, fz} = getHouseFrame(home);
	// the map code measures a whole tile with one scale
	const scale = MathUtils.getMercatorScaleFactorForTile(tileX, tileY, Zoom);
	const offset = MathUtils.tile2meters(tileX, tileY + 1, Zoom);
	const size = 40075016.68 / 2 ** Zoom;
	const [px, pz] = [x - offset.x, z - offset.y];

	return px >= 0 && pz >= 0 && px < size && pz < size ? [{id: home.lot, x: px / scale, z: pz / scale, fx, fz}] : [];
}
