import getMapmoor from "~/lib/mapmoor";
import hangWalls from "./hangWalls";

/** One side, 10 m long, 4 m high at its beginning and 1 m at its end, its foot 0.6 m in the ground; then what lies on top of it */
const getWall = (): {positionBuffer: Float32Array; normalBuffer: Float32Array; uvBuffer: Float32Array} => {
	const corners = [[0, -0.6], [10, -0.6], [0, 4], [10, -0.6], [10, 1], [0, 4]];

	return {
		positionBuffer: new Float32Array([...corners, ...corners].flatMap(([x, y]) => [x, y, 0])),
		normalBuffer: new Float32Array([...corners.flatMap(() => [0, 0.15, 0.98]), ...corners.flatMap(() => [0, 1, 0])]),
		uvBuffer: new Float32Array([...corners.flatMap(([x, y]) => [x / 4.5, y / 3]), ...corners.flatMap(([x]) => [x / 4.5, 64])])
	};
};

test('the V of the side of a wall is 0 along its upper edge, whatever its height is there', () => {
	const {uvBuffer: uv, positionBuffer: position} = hangWalls(getWall());

	for (let i = 0; i < 6; i++) {
		const top = position[i * 3] === 0 ? 4 : 1;

		expect(uv[i * 2 + 1]).toBeCloseTo((position[i * 3 + 1] - top) / 3);
		expect(uv[i * 2]).toBeCloseTo(position[i * 3] / 4.5);
	}
});

test('what lies flat keeps its marks', () => {
	expect(Array.from(hangWalls(getWall()).uvBuffer.slice(12)).filter((_, i) => i % 2 === 1)).toEqual([64, 64, 64, 64, 64, 64]);
});

test('the walls of mapmoor have their corners in that order', () => {
	const line: [number, number][] = [[100, 100], [200, 100]];
	const own = {id: 1, line, height: 2.5, corner: <[number, number]>[0, 0]};
	const {walls} = getMapmoor().createSeaWalls({
		map: {polylines: []}, own: <any>{seaWalls: [own]}, around: [], coast: null, scale: 1, materialNumbers: {concrete_wall: 29, sea_wall: 44}
	});
	const {uvBuffer: uv, positionBuffer: position, normalBuffer: normal, textureIdBuffer: ids} = hangWalls(walls);

	expect(new Set(ids)).toEqual(new Set([44]));

	for (let i = 0; i < ids.length; i++) {
		if (normal[i * 3 + 1] < 0.99) {
			expect(uv[i * 2 + 1]).toBeCloseTo((position[i * 3 + 1] - 2.5) / 3);
		}
	}
});
