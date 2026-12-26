import type Tile from "~/app/objects/Tile";
import type {OpenedBuilding} from "~/app/world/interiors/openBuilding";
import getStoreyShells from "~/app/world/interiors/houseShells";
import type {ViewUniforms} from "~/app/three/materials";
import type Vec2 from "~/lib/math/Vec2";
import {isInHouse} from "~/app/world/interiors/houseWalls";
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

/** Tells the materials which townhouse the camera is in, see `getNextDoor` in materials.ts */
export function setRoom(room: ViewUniforms['room'], tiles: Iterable<Tile>, {x, y, z}: {x: number; y: number; z: number}, pivot: Vec2): void {
	room.size.value.x = 0;

	for (const {interiors, position} of tiles) {
		const house = interiors.find(o => o.house?.key && isInHouse(o.house, x - position.x, z - position.z, y))?.house;

		if (!house) {
			continue;
		}

		const {storeys, unit, frame} = house;
		const last = storeys[storeys.length - 1];

		room.place.value.set(frame.x + position.x - pivot.x, frame.z + position.z - pivot.y, Math.sin(frame.turn), Math.cos(frame.turn));
		room.size.value.set(frame.halfWidth + 0.05 * unit, frame.back, frame.ground, frame.upper);
		room.height.value.set(storeys[0].floorHeight - 0.5 * unit, last.ceilingHeight + 0.5 * unit, storeys[0].ceilingHeight + 0.2 * unit);

		return;
	}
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
