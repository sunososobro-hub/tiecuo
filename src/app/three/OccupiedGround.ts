import Config from "~/app/Config";
import type Tile from "~/app/objects/Tile";
import type {BankLayers} from "~/app/three/forestParts";
import type {GroundPiece} from "~/app/three/grassLand";
import MathUtils from "~/lib/math/MathUtils";
import getMapmoor from "~/lib/mapmoor";
import getOccupant from "~/lib/tile-processing/tile3d/occupants";
import type {Occupied, PlacedKind} from "../../../mapmoor/placement";

const {TileSize} = Config;
/** What lies in the next tile keeps off more than what reaches it: its margin, and it may stick out of its tile. Map units */
const Beyond = 2;

/**
 * May something this large be put here? For whoever scatters things: grass, banks, woods (mapmoor#102). What keeps off what is the table
 * of mapmoor (its docs/placement.md); here only which ground of this game is what. Mercator meters: x north, z east
 */
export default class OccupiedGround {
	private readonly tiles: Map<string, {tile: Tile; ground: GroundPiece[]; occupied: Occupied; isAsked: boolean}> = new Map();

	/**
	 * @param isFloor whether somebody at a place of a tile, in its coordinates, would be in a house or a shop
	 * @param later does a piece of work when there is time
	 */
	public constructor(
		private readonly isFloor: (tile: Tile, x: number, z: number) => boolean,
		private readonly later: (work: () => void) => void = (work): void => work()
	) {
	}

	public add(tile: Tile, ground: GroundPiece[]): void {
		this.tiles.set(OccupiedGround.getKeyOf(tile), {tile, ground, occupied: null, isAsked: false});
	}

	public remove(tile: Tile): void {
		if (this.tiles.get(OccupiedGround.getKeyOf(tile))?.tile === tile) {
			this.tiles.delete(OccupiedGround.getKeyOf(tile));
		}
	}

	/** Takes a few milliseconds the first time: only for tiles near by, and before anybody asks for a place there. Until then nothing keeps off */
	public prepare(tile: Tile): void {
		const entry = this.tiles.get(OccupiedGround.getKeyOf(tile));

		if (entry?.tile === tile && !entry.occupied) {
			entry.occupied = getMapmoor().createOccupied({
				scale: MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(tile.position.x, tile.position.z).lat),
				pieces: entry.ground,
				getOccupant: ({uv, normalId}, i) => getOccupant(normalId[i * 4 + 3], uv[i * 2 + 1]),
				trenches: tile.trenches,
				// Each tile answers for itself. The walls of a house hide what leans into them: only the root is asked for
				sources: [{
					occupant: 'floor',
					isNear: (x, z): boolean => x >= 0 && z >= 0 && x < TileSize && z < TileSize && this.isFloor(tile, x, z)
				}]
			});
		}
	}

	/** Whether `mayStand` knows that tile. If not, it will soon */
	public isPrepared(tile: Tile): boolean {
		const entry = this.tiles.get(OccupiedGround.getKeyOf(tile));

		if (entry && !entry.occupied && !entry.isAsked) {
			entry.isAsked = true;
			this.later(() => this.prepare(tile));
		}

		return !!entry?.occupied;
	}

	/** @param reach how far it reaches to the sides, its leaves and the wind in them too */
	public mayStand(kind: PlacedKind, x: number, z: number, reach: number): boolean {
		const far = reach + Beyond;
		const lastRow = Math.floor((x + far) / TileSize);
		const lastColumn = Math.floor((z + far) / TileSize);

		for (let i = Math.floor((x - far) / TileSize); i <= lastRow; i++) {
			for (let j = Math.floor((z - far) / TileSize); j <= lastColumn; j++) {
				const entry = this.tiles.get(`${i},${j}`);

				if (entry?.occupied && !entry.occupied.mayStand(kind, x - entry.tile.position.x, z - entry.tile.position.z, reach)) {
					return false;
				}
			}
		}

		return true;
	}

	private static getKeyOf({position}: Tile): string {
		return `${Math.floor((position.x + TileSize / 2) / TileSize)},${Math.floor((position.z + TileSize / 2) / TileSize)}`;
	}
}

/** How far each kind reaches to the sides at scale 1, in whatever detail it is drawn. Meters */
export function getReaches(plants: Record<string, any[]>): Record<string, number> {
	return Object.fromEntries(Object.entries(plants).map(([kind, geometries]) => [kind, Math.sqrt(Math.max(...geometries.map(geometry => {
		const {array} = geometry.getAttribute('position');
		let most = 0;

		for (let i = 0; i < array.length; i += 3) {
			most = Math.max(most, array[i] ** 2 + array[i + 2] ** 2);
		}

		return most;
	})))]));
}

/**
 * The same rules, without what would reach over something that takes up room
 * @param reaches of each kind of plant at scale 1, see `getReaches`
 * @param sway what the wind adds
 */
export function keepClear(
	rules: BankLayers, kind: PlacedKind, reaches: Record<string, number>, sway: number, occupied: Pick<OccupiedGround, 'mayStand'>
): BankLayers {
	const clear = (grow: BankLayers['big']): BankLayers['big'] => (...square) => grow(...square)
		.filter(({kind: name, x, z, scale}) => occupied.mayStand(kind, x, z, (reaches[name] ?? 0) * scale + sway));

	return {big: clear(rules.big), under: clear(rules.under), ...(rules.young && {young: clear(rules.young)})};
}
