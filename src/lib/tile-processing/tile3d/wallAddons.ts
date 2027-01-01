import type {BalconyPlace, WallStrip, WindowPlace} from "../../../../mapmoor/buildings";
import type {Building, Fitting} from "~/lib/tile-processing/tile3d/fittings";
import SeededRandom from "~/lib/math/SeededRandom";

// Balconies and rain pipes on the plain blocks of the map (#1330), and which part of a wall is taken already. Where there is room for one is
// worked out by mapmoor (`findWallPlaces`); here is which of these places are used. The same house always gets the same

/** In `fittings` of config.json */
export interface AddonRules {
	/** Share of the houses with balconies, and of the rows of windows, one over the other, that have one on such a house */
	balconyHouses: number;
	balconies: number;
	/** Share of the ends of walls with a pipe down from the roof */
	pipes: number;
}

/** What mapmoor is asked for, meters. The air before a balcony is for the street too: none over a narrow alley */
const BalconyRoom = {half: 1.6, bottom: 0.02, top: 2.7, out: 2};
export const PipeRoom = {left: 0.27, right: 0.5, out: 0.6};
/** As the model hangs there, with its door and its rod for the washing (world/fittings/fittingModels.ts) */
export const BalconySize = {half: 1.5, bottom: 0.02, top: 2.62, out: 1.26};
/** One storey of a pipe */
export const PipeHeight = 3.3;
const Storey = 3.3;
/** The widest painted window that the door covers */
const DoorCovers = 2.36;
/** Somebody walks below a balcony, and lorries stop there: its foot over the ground, meters */
const LeastLift = 2.6;
/** Shorter walls have no pipe */
const LeastPipe = 2.4;

/** Where the tile lies on the map. A house over the edge of a tile is in both of them, and gets the same whichever draws it */
export type TileOrigin = readonly [x: number, z: number];

/** So wide are the squares of the map that lots are drawn for, map units: the same wall lies a little differently in the next tile */
const LotSquare = 3;

/** One number for a house, or for a place on it; not those that cages and tanks go by */
function getLot(id: number, x: number = 0, z: number = 0): number {
	const [a, b] = [x, z].map(v => Math.round(v / LotSquare));

	return new SeededRandom((Math.imul(id, 1597334677) + Math.imul(a, 73856093) + Math.imul(b, 83492791) ^ 0x5bd1e995) & 0x7fffffff).generate();
}

/** Is there to be a balcony in this row of windows, if it has the room */
function hasBalcony(
	{id, isHome}: Building, x: number, z: number, {balconyHouses, balconies}: AddonRules, [originX, originZ]: TileOrigin
): boolean {
	return isHome && getLot(id[0]) < balconyHouses && getLot(id[0], originX + x, originZ + z) < balconies;
}

/** For `findWallPlaces` */
export const getAddonRoom = (buildings: readonly Building[], rules: AddonRules, origin: TileOrigin = [0, 0]): {
	balcony: typeof BalconyRoom & {isWanted: (piece: number, x: number, z: number) => boolean};
	strip: typeof PipeRoom;
} => ({
	balcony: {...BalconyRoom, isWanted: (piece, x, z) => hasBalcony(buildings[piece], x, z, rules, origin)},
	strip: PipeRoom
});

interface Side {
	piece: number;
	x: number;
	y: number;
	z: number;
	rotation: number;
}

/** From the place of a thing on its wall, meters: to the left and right as seen from the street, down and up */
type Reach = [left: number, right: number, down: number, up: number];

/** What hangs on the walls already, so that nothing hangs on anything else */
export class WallRoom {
	private readonly taken: Map<number, (Side & {reach: Reach})[]> = new Map();

	public constructor(public readonly scale: number) {
	}

	public isFree(side: Side, [left, right, down, up]: Reach): boolean {
		return !this.taken.get(side.piece)?.some(other => {
			const [dx, dz] = [other.x - side.x, other.z - side.z];
			const [cos, sin] = [Math.cos(side.rotation), Math.sin(side.rotation)];
			const [along, off, over] = [dx * cos - dz * sin, dx * sin + dz * cos, other.y - side.y].map(v => v / this.scale);
			const [otherLeft, otherRight, otherDown, otherUp] = other.reach;

			return Math.cos(other.rotation - side.rotation) > 0.99 && Math.abs(off) < 0.3 &&
				along - otherLeft < right && along + otherRight > -left && over - otherDown < up && over + otherUp > -down;
		});
	}

	public take({piece, x, y, z, rotation}: Side, reach: Reach): void {
		this.taken.set(piece, this.taken.get(piece) ?? []);
		this.taken.get(piece).push({piece, x, y, z, rotation, reach});
	}
}

/**
 * The balconies and pipes. They take their part of the wall in `room`; the windows that a balcony brings its own door for are in `covered`
 *
 * @param getFrame the painted window without its lintel and sill: how wide it is, meters
 */
export function chooseAddons(
	{windows, balconies, strips}: {windows: WindowPlace[]; balconies: BalconyPlace[]; strips: WallStrip[]},
	buildings: readonly Building[], rules: AddonRules & {highest: number}, room: WallRoom, getFrame: (window: WindowPlace) => number,
	origin: TileOrigin = [0, 0]
): {fittings: Fitting[]; covered: Set<number>} {
	const fittings: Fitting[] = [];
	const covered = new Set<number>();

	for (const place of balconies) {
		const {piece, window, x, y, z, rotation, storey, lift} = place;
		const wider = Math.max(1, getFrame(windows[window]) / DoorCovers);
		const higher = storey / Storey;
		const reach: Reach = [
			BalconySize.half * wider + 0.03, BalconySize.half * wider + 0.03, -BalconySize.bottom * higher, BalconySize.top * higher
		];

		if (
			lift < LeastLift || lift + storey > rules.highest || BalconySize.half * wider > BalconyRoom.half || higher < 0.85 || higher > 1.2 ||
			!hasBalcony(buildings[piece], windows[window].x, windows[window].z, rules, origin) || !room.isFree(place, reach)
		) {
			continue;
		}

		room.take(place, reach);
		covered.add(window);
		fittings.push({kind: 'balcony', x, y, z, rotation, wider, higher, building: buildings[piece].id});
	}

	for (const place of strips) {
		const {piece, x, y, z, rotation, height} = place;
		const {id} = buildings[piece];
		const reach: Reach = [PipeRoom.left, PipeRoom.right, 0, height];

		if (height < LeastPipe || height > rules.highest || getLot(id[0] + 1, origin[0] + x, origin[1] + z) >= rules.pipes || !room.isFree(place, reach)) {
			continue;
		}

		room.take(place, reach);

		const count = Math.max(1, Math.round(height / PipeHeight));
		const step = height / count;

		for (let i = 0; i < count; i++) {
			fittings.push({
				kind: 'pipe', x, y: y + i * step * room.scale, z, rotation, wider: 1, higher: step / PipeHeight, building: id
			});
		}
	}

	return {fittings, covered};
}
