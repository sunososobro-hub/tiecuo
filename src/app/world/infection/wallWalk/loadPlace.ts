// A real tile as the walking person meets it: the same buffers as `Tile` keeps, without any drawing
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import MathUtils from "~/lib/math/MathUtils";

export interface Place {
	/** A new one each time: doors and opened houses are kept in it */
	create(): {collision: WalkCollision; tile: CollisionTile};
	centre: {x: number; z: number};
	size: number;
	scale: number;
}

const provider = new Tile3DFromVectorProvider({
	overpassEndpoint: '',
	heightPromise: async (p: Float32Array | Float64Array): Promise<Float64Array> => new Float64Array(p.length / 2)
});

export default async function loadPlace(name: string): Promise<Place> {
	const [x, y] = name.split('_').map(Number);
	const buffers = Tile3DFeaturesToBuffersConverter.convert(await provider.getCollection({x, y, zoom: 16}));
	const size = MathUtils.getTileSizeInMeters(16);
	const position = MathUtils.tile2meters(x, y + 1);
	const {extruded} = buffers;
	const offsets: [number, [number, number]][] = [];

	for (let i = 0; i < extruded.idBuffer.length; i += 2) {
		const next = extruded.offsetBuffer[i / 2 + 1] || extruded.positionBuffer.length / 3;

		offsets.push([i / 2, [extruded.offsetBuffer[i / 2], next - extruded.offsetBuffer[i / 2]]]);
	}

	const create = (): {collision: WalkCollision; tile: CollisionTile} => {
		const hidden = new Set<number>();
		const tile: CollisionTile = {
			position: {x: position.x, z: position.y},
			extrudedMesh: {positions: extruded.positionBuffer, data: extruded},
			instanceBuffers: new Map(Object.entries(buffers.instances).map(([key, value]) => [key, {rawLOD0: value.interleavedBufferLOD0}])),
			interiors: [],
			buildingOffsetMap: new Map(offsets),
			isBuildingVisible: id => !hidden.has(id),
			addInterior: (id, interior) => {
				hidden.add(id);
				tile.interiors.push(interior);
			},
			water: buffers.water
		};

		return {collision: new WalkCollision(() => [tile], size, true), tile};
	};

	return {create, size, scale: MathUtils.getMercatorScaleFactorForTile(x, y, 16), centre: {x: position.x + size / 2, z: position.y + size / 2}};
}
