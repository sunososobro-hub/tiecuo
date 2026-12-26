import type Tile from "~/app/objects/Tile";
import type {OpenedBuilding} from "~/app/world/interiors/openBuilding";
import getStoreyShells from "~/app/world/interiors/houseShells";
import {isInRing, getCorners} from "~/app/world/interiors/housePlan";
import type {RoomShell} from "~/app/world/interiors/roomShell";

// The floors above the ground floor (#14). Nobody sees them from the street, so they are built for the house that one
// stands in, or at whose door one is, and taken away behind one's back

/** From the front door, in map units */
const [NearDoor, FarDoor] = [7, 16];

interface Storeys {
	tile: Tile;
	interior: OpenedBuilding;
	/** One for each floor that is built, from the second one up */
	floors: any[][];
}

export default class Upstairs {
	private readonly houses: Map<OpenedBuilding, Storeys> = new Map();

	/** @param build puts the rooms into the picture, and gives back what is to be taken away later */
	public constructor(
		private readonly build: (tile: Tile, shells: RoomShell[]) => any[], private readonly remove: (tile: Tile, meshes: any[]) => void
	) {
	}

	private isNear({door, house}: OpenedBuilding, x: number, z: number, reach: number): boolean {
		return Math.hypot(door.x - x, door.z - z) < reach || house.storeys.some(({sides}) => isInRing(x, z, getCorners(sides)));
	}

	/** One floor in one frame at most: a big one takes a while */
	public update(tiles: Iterable<Tile>, x: number, z: number): void {
		for (const [interior, storeys] of this.houses) {
			if (!this.isNear(interior, x - storeys.tile.position.x, z - storeys.tile.position.z, FarDoor)) {
				storeys.floors.forEach(meshes => this.remove(storeys.tile, meshes));
				this.houses.delete(interior);
			}
		}

		for (const tile of tiles) {
			const [localX, localZ] = [x - tile.position.x, z - tile.position.z];

			for (const interior of tile.interiors) {
				const {house} = interior;

				if (!house || house.storeys.length < 2 || !this.isNear(interior, localX, localZ, NearDoor)) {
					continue;
				}

				const storeys = this.houses.get(interior) ?? {tile, interior, floors: []};

				this.houses.set(interior, storeys);

				if (storeys.floors.length < house.storeys.length - 1) {
					storeys.floors.push(this.build(tile, getStoreyShells(house, storeys.floors.length + 1)));
					return;
				}
			}
		}
	}

	/** The meshes go with the tile */
	public removeTile(tile: Tile): void {
		for (const [interior, storeys] of this.houses) {
			if (storeys.tile === tile) {
				storeys.floors.forEach(meshes => this.remove(tile, meshes));
				this.houses.delete(interior);
			}
		}
	}
}
