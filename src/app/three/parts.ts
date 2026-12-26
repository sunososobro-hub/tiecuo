import SystemManager from "~/app/SystemManager";
import Tile from "~/app/objects/Tile";
import MapMaterials, {ViewUniforms} from "~/app/three/materials";
import createCars from "~/app/three/cars";

/** The colors of the sky, linear */
export interface SkyUniforms {
	horizon: any;
	zenith: any;
	sun: any;
	glow: any;
}

/** What a part of the picture gets to work with */
export interface ThreeContext {
	renderer: any;
	scene: any;
	camera: any;
	/** For things that belong to no tile: placed in Mercator meters, as `Tile.position`, and kept in place when the pivot moves */
	world: any;
	/** Uniforms that change with the frame: time, camera, lit windows */
	view: ViewUniforms;
	/** For what mirrors it */
	sky: SkyUniforms;
	materials: MapMaterials;
	systemManager: SystemManager;
}

/** One kind of thing on the map, in a file of its own. How to add one: docs/engine-three.md */
export interface ThreePart {
	/** Before every frame. Seconds since the last one */
	update?(deltaTime: number): void;
	/** A tile has arrived. What is added to `group` is in tile coordinates (x north, z east) and goes away with it */
	addTile?(tile: Tile, group: any): void;
	/** Free geometries here; the group is already out of the scene */
	removeTile?(tile: Tile, group: any): void;
}

/** One line for each */
export const ThreeParts: ((context: ThreeContext) => ThreePart)[] = [
	createCars
];
