import Handler, {RequestedHeightParams} from "~/lib/tile-processing/tile3d/handlers/Handler";
import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import Vec2 from "~/lib/math/Vec2";
import {TileSize} from "~/lib/tile-processing/tile3d/tileGrid";
import {BankThing, getBankThings, suitsBank} from "~/lib/tile-processing/tile3d/taiwan/banks";

/** Boulders and giant taro along the waterways of a tile, see `banks.ts` */
export default class BankHandler implements Handler {
	private readonly waterways: VectorPolyline[];
	private mercatorScale: number = 1;
	private instances: Tile3DInstance[] = [];
	private isHouse: (x: number, y: number) => boolean = (): boolean => false;

	public constructor(polylines: VectorPolyline[]) {
		this.waterways = polylines.filter(line => line.descriptor.type === 'waterway');
	}

	public keepClearOfHouses(isHouse: (x: number, y: number) => boolean): void {
		this.isHouse = isHouse;
	}

	public setRoadGraph(): void {}

	public setMercatorScale(scale: number): void {
		this.mercatorScale = scale;
	}

	public getRequestedHeightPositions(): RequestedHeightParams {
		const things: BankThing[] = this.waterways.flatMap(line => getBankThings(
			line.osmReference?.id ?? 0,
			line.nodes.map(node => new Vec2(node.x, node.y)),
			line.descriptor.width,
			this.mercatorScale,
			TileSize
		)).filter(({x, y}) => !this.isHouse(x, y));

		if (things.length === 0) {
			return null;
		}

		return {
			positions: new Float64Array(things.flatMap(({x, y}) => [x, y])),
			callback: (heights: Float64Array): void => {
				this.instances = things
					.map((thing, i): Tile3DInstance => ({
						type: 'instance',
						instanceType: thing.type,
						x: thing.x,
						y: heights[i] * this.mercatorScale,
						z: thing.y,
						scale: thing.scale * this.mercatorScale,
						rotation: thing.rotation
					}))
					.filter((_, i) => suitsBank(things[i].type, heights[i]));
			}
		};
	}

	public getFeatures(): Tile3DFeature[] {
		return this.instances;
	}
}
