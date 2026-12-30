import Earthworks from "~/lib/earthworks/Earthworks";
import getRoadStrips, {RoadLine} from "~/lib/earthworks/roadStrips";
import {CellSize, TileCells} from "~/lib/earthworks/grid";
import {useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Tile3DProjectedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DProjectedGeometryBuilder";
import {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import Vec2 from "~/lib/math/Vec2";

// straight-skeleton is loaded for roofs, which are not looked at here
jest.mock('straight-skeleton', () => ({}));

const hillside = (x: number, z: number): number => x * 0.6 + z * 0.05;
const build = (roads: RoadLine[], land: typeof hillside): Earthworks => new Earthworks(getRoadStrips(roads, CellSize * TileCells, land), land);

test('in the distance the same ground is there without the cuts (#948)', () => {
	const works = build([{points: [[300, 0], [300, 611]], halfWidth: 3}], hillside);
	const getSize = (position: ArrayLike<number>): number => {
		let area = 0;

		for (let i = 0; i < position.length; i += 9) {
			area += Math.abs(
				(position[i + 3] - position[i]) * (position[i + 8] - position[i + 2]) - (position[i + 5] - position[i + 2]) * (position[i + 6] - position[i])
			) / 2;
		}

		return area;
	};
	const make = (nodes: [number, number][], add: (builder: Tile3DProjectedGeometryBuilder) => void): Tile3DProjectedGeometry => useEarthworks(works, () => {
		const builder = new Tile3DProjectedGeometryBuilder();

		builder.addRing(Tile3DRingType.Outer, nodes.map(([x, z]) => new Vec2(x, z)));
		add(builder);

		return builder.getGeometry();
	});
	const addRoad = (builder: Tile3DProjectedGeometryBuilder): void => builder.addPath({width: 6, uvFollowRoad: true, textureId: ProjectedTextures.Asphalt});
	const road = make([[300, 20], [300, 590]], addRoad);

	expect(road.far.positionBuffer.length).toBeLessThan(road.positionBuffer.length / 4);
	expect(getSize(road.far.positionBuffer) / getSize(road.positionBuffer)).toBeCloseTo(1, 2);
	expect(road.far.textureIdBuffer.length).toBe(road.far.positionBuffer.length / 3);
	expect(road.far.uvBuffer.length).toBe(road.far.textureIdBuffer.length * 2);

	const fence = make([[300, 20], [300, 590]], builder => builder.addFence({minHeight: 0, height: 2, width: 3, textureId: ProjectedTextures.MetalFence}));

	expect(fence.far.positionBuffer.length).toBeLessThan(fence.positionBuffer.length / 4);
	// away from any road there is only one of it
	expect(make([[60, 20], [60, 590]], addRoad).far).toBeUndefined();
});
