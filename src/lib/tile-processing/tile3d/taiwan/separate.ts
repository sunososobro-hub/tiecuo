import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {Area, getArea, getPieces, intersect, subtract} from "~/lib/tile-processing/tile3d/taiwan/polygons";

// Outlines of the map lie over each other here and there (the same house drawn twice, footprints of two sources,
// neighbours a few decimeters into each other): walls stick through walls and windows are cut in half (#339).
// So no two houses share ground: the larger one stays, the other one loses what is under it. Sizes are in meters

type Point = [number, number];

/** Less than this in square meters is not worth a new outline */
const MinOverlap = 0.02;
/** A house with less than this left is gone, and so is one of which only this share is left */
const MinLeft = 10;
const MinShare = 0.3;

function getSignedArea(points: Point[]): number {
	return points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2;
}

const getSize = (area: Area): number => getPieces(area, 0).reduce((sum, {outer, holes}) =>
	sum + Math.abs(getSignedArea(outer)) - holes.reduce((s, h) => s + Math.abs(getSignedArea(h)), 0), 0);

export default function separateBuildings(areas: VectorArea[], scale: number): VectorArea[] {
	const houses = areas.map((area, index) => {
		// Parts of a building lie in each other on purpose, and what starts in the air is a bridge between two
		if (area.descriptor.type !== 'building' || area.descriptor.buildingMinHeight > 0) {
			return null;
		}

		const rings = area.rings.map(r => r.nodes.map(n => <Point>[n.x / scale, n.y / scale]));
		const outers = rings.filter((_, i) => area.rings[i].type === VectorAreaRingType.Outer);
		const holes = rings.filter((_, i) => area.rings[i].type === VectorAreaRingType.Inner);
		const shape = subtract(getArea(outers), getArea(holes));
		const xs = rings.flat().map(p => p[0]);
		const ys = rings.flat().map(p => p[1]);

		return {
			index, area, shape, size: getSize(shape), turn: Math.sign(getSignedArea(outers[0] ?? [])) || 1,
			box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
		};
	}).filter(h => h && h.size > 0);

	// The same order in every tile which has these houses
	houses.sort((a, b) => b.size - a.size || (a.area.osmReference?.id ?? 0) - (b.area.osmReference?.id ?? 0));

	const result: VectorArea[][] = areas.map(area => [area]);
	const kept: typeof houses = [];
	// Ground a house lost without another house under it: a part of a building standing there would float (#363)
	const orphanGround: Area[] = [];

	for (const house of houses) {
		const [x0, y0, x1, y1] = house.box;
		const over = kept.filter(({box}) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0)
			.filter(other => getSize(intersect(house.shape, other.shape)) > MinOverlap);

		if (over.length === 0) {
			kept.push(house);
			continue;
		}

		const left = subtract(house.shape, over.flatMap(h => h.shape));
		const piece = getPieces(left, MinLeft).sort((a, b) => Math.abs(getSignedArea(b.outer)) - Math.abs(getSignedArea(a.outer)))[0];

		if (!piece || Math.abs(getSignedArea(piece.outer)) < house.size * MinShare) {
			result[house.index] = [];
			orphanGround.push(left);
			continue;
		}

		orphanGround.push(subtract(left, getArea([piece.outer])));

		const toRing = (points: Point[], turn: number, type: VectorAreaRingType): VectorArea['rings'][number] => {
			const ordered = Math.sign(getSignedArea(points)) === turn ? points : points.slice().reverse();

			return {
				type,
				nodes: [...ordered, ordered[0]].map(([x, y]) =>
					({type: <const>'node', osmReference: null, descriptor: null, x: x * scale, y: y * scale, rotation: 0}))
			};
		};
		const rings = [
			toRing(piece.outer, house.turn, VectorAreaRingType.Outer),
			...piece.holes.map(hole => toRing(hole, -house.turn, VectorAreaRingType.Inner))
		];

		result[house.index] = [{...house.area, descriptor: {...house.area.descriptor, ombb: undefined}, rings}];
		kept.push({...house, shape: getArea([piece.outer])});
	}

	if (orphanGround.length > 0) {
		const lost = orphanGround.flat();
		const standing = kept.flatMap(h => h.shape);

		areas.forEach((area, index) => {
			// Only what starts in the air can be left floating; houses themselves were settled above
			if (area.descriptor.type === 'building' && !(area.descriptor.buildingMinHeight > 0)) {
				return;
			}

			const rings = area.rings.filter(r => r.type === VectorAreaRingType.Outer)
				.map(r => r.nodes.map(n => <Point>[n.x / scale, n.y / scale]));
			const shape = getArea(rings);
			const size = getSize(shape);

			if (size > 0 && getSize(intersect(shape, lost)) > size / 2 &&
				getSize(intersect(shape, standing)) <= size / 2) {
				result[index] = [];
			}
		});
	}

	return result.flat();
}
