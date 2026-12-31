import {buildSkeleton, Skeleton} from "~/lib/tile-processing/tile3d/builders/straightSkeleton";

const close = (ring: [number, number][]): [number, number][] => [...ring, ring[0]];
const area = (points: number[][]): number => points.reduce((sum, [x, y], i) => {
	const [x1, y1] = points[(i + 1) % points.length];

	return sum + (x * y1 - x1 * y) / 2;
}, 0);
const getFace = ({vertices, polygons}: Skeleton, i: number): number[][] => polygons[i].map(v => vertices[v]);

/** Whatever the outline: a face for each wall, from its end to its start, and together they cover the house once */
function expectFaces(rings: [number, number][][], skeleton: Skeleton): void {
	const corners = rings.map(ring => ring.slice(0, -1));
	let at = 0;

	expect(skeleton.polygons).toHaveLength(corners.flat().length);

	for (const ring of corners) {
		ring.forEach((corner, i) => {
			const face = getFace(skeleton, at + i);

			expect(face[0].slice(0, 2)).toEqual(corner.map(Math.fround));
			expect(face[face.length - 1].slice(0, 2)).toEqual(ring[(i + ring.length - 1) % ring.length].map(Math.fround));
			expect(area(face)).toBeGreaterThan(0);
		});
		at += ring.length;
	}

	const covered = skeleton.polygons.reduce((sum, _, i) => sum + area(getFace(skeleton, i)), 0);

	expect(covered).toBeCloseTo(corners.reduce((sum, ring) => sum + area(ring), 0), 2);
}

test('a box has a ridge along its middle', () => {
	const rings = [close([[10, 10], [30, 10], [30, 22], [10, 22]])];
	const skeleton = buildSkeleton(rings);

	expectFaces(rings, skeleton);
	expect(skeleton.vertices).toHaveLength(6);
	expect(getFace(skeleton, 1)).toEqual([[30, 10, 0], [24, 16, 6], [16, 16, 6], [10, 10, 0]]);
});

test('an L, and a house around a yard', () => {
	const bent = [close([[10, 10], [34, 10], [34, 20], [20, 20], [20, 32], [10, 32]])];
	const yard = [close([[10, 10], [44, 10], [44, 40], [10, 40]]), close([[20, 18], [20, 32], [34, 32], [34, 18]])];

	expectFaces(bent, buildSkeleton(bent));
	expectFaces(yard, buildSkeleton(yard));
	expect(buildSkeleton(bent).vertices.slice(6).map(([x, y]) => [x, y]).sort()).toEqual([[15, 15], [15, 27], [29, 15]]);
});

test('a corner on a straight wall cuts the roof straight in, on both sides of the ridge', () => {
	const rings = [close([[10, 10], [20, 10], [30, 10], [30, 22], [10, 22]])];
	const skeleton = buildSkeleton(rings);

	expectFaces(rings, skeleton);
	expect(getFace(skeleton, 1)).toEqual([[20, 10, 0], [20, 16, 6], [16, 16, 6], [10, 10, 0]]);
	expect(getFace(skeleton, 2)).toEqual([[30, 10, 0], [24, 16, 6], [20, 16, 6], [20, 10, 0]]);
	expect(getFace(skeleton, 4)).toContainEqual([20, 16, 6]);
	// the ring may just as well begin at that corner, or have several in a row
	const turned = [close([[20, 10], [25, 10], [30, 10], [30, 22], [10, 22], [10, 10]])];

	expectFaces(turned, buildSkeleton(turned));
});

test('a round house has all its faces meet in the middle', () => {
	const rings = [close(Array.from({length: 24}, (_, i): [number, number] => [50 + 11 * Math.cos(i / 12 * Math.PI), 50 + 11 * Math.sin(i / 12 * Math.PI)]))];

	expectFaces(rings, buildSkeleton(rings));
});

test('a point that is there twice is one corner', () => {
	const box: [number, number][] = [[510, 10], [530, 10], [530, 22], [510, 22]];

	expect(buildSkeleton([close([box[0], box[1], box[1], [530.000001, 10], ...box.slice(2)])])).toEqual(buildSkeleton([close(box)]));
});

test('rings that go the wrong way, or are no ring, get no roof', () => {
	const box: [number, number][] = [[10, 10], [30, 10], [30, 22], [10, 22]];

	expect(buildSkeleton([close([...box].reverse())])).toBeNull();
	expect(buildSkeleton([close(box), close([[15, 14], [18, 14], [18, 17], [15, 17]])])).toBeNull();
	expect(buildSkeleton([close([[10, 10], [30, 10]])])).toBeNull();
});
