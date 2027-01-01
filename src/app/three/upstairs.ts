import type Tile from "~/app/objects/Tile";
import type {OpenedBuilding} from "~/app/world/interiors/openBuilding";
import getStoreyShells from "~/app/world/interiors/houseShells";
import type {ViewUniforms} from "~/app/three/materials";
import type Vec2 from "~/lib/math/Vec2";
import {isInHouse, isStoreyNear} from "~/app/world/interiors/houseWalls";
import {isInRing, isPlanned, getCorners} from "~/app/world/interiors/housePlan";
import type {RoomShell} from "~/app/world/interiors/roomShell";

// The floors above the ground floor (#14). Nobody sees them from the street, so they are built for the house that one
// stands in, or at whose door one is, and taken away behind one's back

/** From the front door, in map units */
const [NearDoor, FarDoor] = [7, 16];
/** A floor of a block goes when one is this much farther up or down than where it comes, map units */
const StoreySlack = 1.5;

interface Storeys {
	tile: Tile;
	/** The meshes of each floor that is built, by its number: 1 is the one above the ground floor */
	floors: Map<number, any[]>;
	isBuilding: boolean;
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

interface Builder {
	/** Works out the rooms among the work of the frames, puts them into the picture and gives back what is to be taken away later */
	build: (key: object, tile: Tile, shells: RoomShell[], done: (meshes: any[]) => void) => void;
	/** Stops what was begun under this key */
	drop: (key: object) => void;
	remove: (tile: Tile, meshes: any[]) => void;
}

export default class Upstairs {
	private readonly houses: Map<OpenedBuilding, Storeys> = new Map();

	public constructor(private readonly builder: Builder) {
	}

	private isNear({door, house}: OpenedBuilding, x: number, z: number, reach: number): boolean {
		return Math.hypot(door.x - x, door.z - z) < reach || house.storeys.some(({sides}) => isInRing(x, z, getCorners(sides)));
	}

	private leave(interior: OpenedBuilding, storeys: Storeys): void {
		this.builder.drop(storeys);
		storeys.floors.forEach(meshes => this.builder.remove(storeys.tile, meshes));
		this.houses.delete(interior);
	}

	/** One floor after the other */
	public update(tiles: Iterable<Tile>, x: number, y: number, z: number): void {
		for (const [interior, storeys] of this.houses) {
			// The houses of a tile are opened anew when a shop is cut out of one of them
			if (!storeys.tile.interiors.includes(interior) ||
				!this.isNear(interior, x - storeys.tile.position.x, z - storeys.tile.position.z, FarDoor)) {
				this.leave(interior, storeys);
				continue;
			}

			for (const [level, meshes] of storeys.floors) {
				if (!isStoreyNear(interior.house.storeys[level], y, StoreySlack)) {
					this.builder.remove(storeys.tile, meshes);
					storeys.floors.delete(level);
				}
			}
		}

		for (const tile of tiles) {
			const [localX, localZ] = [x - tile.position.x, z - tile.position.z];

			for (const interior of tile.interiors) {
				const {house} = interior;

				if (!house || house.storeys.length < 2 || !this.isNear(interior, localX, localZ, NearDoor)) {
					continue;
				}

				const storeys = this.houses.get(interior) ?? {tile, floors: new Map(), isBuilding: false};

				this.houses.set(interior, storeys);

				const level = storeys.isBuilding ? -1 : house.storeys.findIndex((storey, i) => (
					i > 0 && !storeys.floors.has(i) && isPlanned(storey) && isStoreyNear(storey, y)
				));

				if (level > 0) {
					storeys.isBuilding = true;
					this.builder.build(storeys, tile, getStoreyShells(house, level), meshes => {
						storeys.floors.set(level, meshes);
						storeys.isBuilding = false;
					});
				}
			}
		}
	}

	/** Before the group of the tile goes */
	public removeTile(tile: Tile): void {
		for (const [interior, storeys] of this.houses) {
			if (storeys.tile === tile) {
				this.leave(interior, storeys);
			}
		}
	}
}
