import {textureLoad, texture, vec2, float, int, ivec2, Fn, If} from 'three/tsl';
import Config from "~/app/Config";
import {toRoom} from "~/app/three/forestLand";
import {Enough, MistPlaces, WoodFrom, WoodTo} from "~/app/three/mistWood";
import type BuiltUpLand from "~/app/three/BuiltUpLand";
import type {ViewUniforms} from "~/app/three/materials";

/** `getMistWood` of mistWood.ts as a node for the vertex stage: x is the share, y how low. place: of the scene, x and z */
export function createMistWood(builtUp: BuiltUpLand, view: ViewUniforms): (place: any) => any {
	const side = Config.TerrainMaskResolution;
	const addWood = (sum: any, at: any): void => {
		const tile = vec2(at.y.sub(view.mapCorner.y), view.mapCorner.x.sub(at.x)).div(Config.TileSize).toVar();
		const slot = textureLoad(builtUp.map, ivec2(tile.clamp(0, side - 1))).x.mul(255).round().toVar();

		// no tile there, no wood planted there
		If(tile.x.min(tile.y).greaterThanEqual(0).and(tile.x.max(tile.y).lessThan(side)).and(slot.lessThan(254)), () => {
			const inTile = tile.fract();
			const picture = vec2(inTile.x, inTile.y.oneMinus()).mul(builtUp.uvScale).add(builtUp.uvOffset);
			const room = toRoom(texture(builtUp.texture, picture).depth(int(slot)).level(0).y);

			sum.addAssign(room.smoothstep(WoodFrom, WoodTo));
		});
	};

	return Fn(([place]: any[]): any => {
		const inner = float(0).toVar();
		const outer = float(0).toVar();

		for (const [dx, dz] of MistPlaces.inner) {
			addWood(inner, place.add(vec2(dx, dz)).toVar());
		}

		for (const [dx, dz] of MistPlaces.outer) {
			addWood(outer, place.add(vec2(dx, dz)).toVar());
		}

		return vec2(inner.smoothstep(0, Enough).oneMinus(), inner.add(outer).smoothstep(0, Enough));
	}) as unknown as (place: any) => any;
}
