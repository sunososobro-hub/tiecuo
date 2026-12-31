import WallsBuilder from "~/lib/tile-processing/tile3d/builders/WallsBuilder";
import Vec2 from "~/lib/math/Vec2";

const build = (width: number, depth: number): ReturnType<typeof WallsBuilder.build> => WallsBuilder.build({
	vertices: [new Vec2(0, 0), new Vec2(width, 0), new Vec2(width, depth), new Vec2(0, depth), new Vec2(0, 0)],
	minHeight: 0,
	height: 6.6,
	levels: 2,
	windowWidth: 4,
	textureIdWall: 1,
	textureIdWindow: 2
});

describe('WallsBuilder', () => {
	it('should put no window on a short return wall, where it would be cut at the corner (#339)', () => {
		// Front and back 12 m get windows, the 2.5 m sides stay plain wall
		const {textureId} = build(12, 2.5);
		const perSegment = [0, 1, 2, 3].map(i => textureId[i * 6]);

		expect(perSegment.filter(id => id === 2)).toHaveLength(2);
		expect(perSegment.filter(id => id === 1)).toHaveLength(2);
	});

	it('should still put windows on a normal wall', () => {
		const {textureId} = build(12, 12);

		expect([0, 1, 2, 3].map(i => textureId[i * 6])).toEqual([2, 2, 2, 2]);
	});
});

it('should take from outside at which angle walls look round', () => {
	const eightSides = Array.from({length: 9}, (_, i) => new Vec2(20 * Math.cos(i % 8 * Math.PI / 4), 20 * Math.sin(i % 8 * Math.PI / 4)));
	const getNormals = (smoothNormalsAngle?: number): string => WallsBuilder.build({
		vertices: eightSides.slice(), minHeight: 0, height: 6, levels: 2, windowWidth: 4, textureIdWall: 1, textureIdWindow: 2, smoothNormalsAngle
	}).normal.map(v => v.toFixed(3)).join();

	expect(getNormals()).toBe(getNormals(30));
	expect(getNormals(50)).not.toBe(getNormals(30));
});
