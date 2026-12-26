import {Clipper, ClipperOffset, ClipType, EndType, JoinType, Paths, PolyFillType, PolyTree, PolyType} from 'clipper-lib';

/** Adding, cutting and growing areas on the ground, with Clipper (Boost licence). Points are [x, z] in meters */

type Point = [number, number];

/** Rings: outer ones and holes lie together, told apart by the way they turn */
export type Area = {X: number; Y: number}[][];

/** Clipper counts in whole numbers: millimeters */
const Unit = 1000;
const ArcError = 0.03 * Unit;

const toPath = (points: Point[]): Area[number] => points.map(([x, z]) => ({X: Math.round(x * Unit), Y: Math.round(z * Unit)}));

function run(type: number, subject: Area, clip: Area): Area {
	if (subject.length === 0 || type === ClipType.ctIntersection && clip.length === 0) {
		return [];
	}

	const clipper = new Clipper();
	const result = new Paths();

	clipper.AddPaths(subject, PolyType.ptSubject, true);
	clipper.AddPaths(clip, PolyType.ptClip, true);
	clipper.Execute(type, result, PolyFillType.pftNonZero, PolyFillType.pftNonZero);

	return result;
}

/** Outlines in any order and direction, over each other or not */
export function getArea(outlines: Point[][]): Area {
	const paths = outlines.filter(outline => outline.length > 2).map(toPath);

	return paths.length === 0 ? [] : Clipper.SimplifyPolygons(
		paths.map(path => Clipper.Orientation(path) ? path : path.reverse()), PolyFillType.pftNonZero
	);
}

export const unite = (...areas: Area[]): Area => run(ClipType.ctUnion, areas.flat(), []);
export const subtract = (area: Area, other: Area): Area => run(ClipType.ctDifference, area, other);
export const intersect = (area: Area, other: Area): Area => run(ClipType.ctIntersection, area, other);

/** Grown by `distance`, or shrunk when it is negative. Corners that move outwards become round */
export function grow(area: Area, distance: number, isRound: boolean = true): Area {
	const offset = new ClipperOffset(2, ArcError);
	const result = new Paths();

	offset.AddPaths(area, isRound ? JoinType.jtRound : JoinType.jtMiter, EndType.etClosedPolygon);
	offset.Execute(result, distance * Unit);

	return result;
}

/** Inner corners get this radius, and gaps narrower than twice that are closed */
export const close = (area: Area, radius: number): Area => grow(grow(area, radius), -radius);

/** Outer corners get this radius, and what is narrower than twice that goes */
export const round = (area: Area, radius: number): Area => grow(grow(area, -radius), radius);

/** A strip along a line, half to each side */
export function getStrip(line: Point[], width: number, ends: 'flat' | 'round' = 'flat'): Area {
	const offset = new ClipperOffset(2, ArcError);
	const result = new Paths();

	offset.AddPath(toPath(line), JoinType.jtRound, ends === 'flat' ? EndType.etOpenButt : EndType.etOpenRound);
	offset.Execute(result, width / 2 * Unit);

	return result;
}

export function getDisc([x, z]: Point, radius: number): Area {
	return [toPath(Array.from({length: 16}, (_, i): Point =>
		[x + radius * Math.cos(i * Math.PI / 8), z + radius * Math.sin(i * Math.PI / 8)]))];
}

/** All rings as closed lines, the first point again at the end */
export function getRings(area: Area): Point[][] {
	return area.map(path => [...path, path[0]].map(({X, Y}): Point => [X / Unit, Y / Unit]));
}

/** Each piece with its holes. Slivers below `minSize` square meters are left out */
export function getPieces(area: Area, minSize: number = 0.05): {outer: Point[]; holes: Point[][]}[] {
	const tree = new PolyTree();
	const clipper = new Clipper();
	const toPoints = (path: Area[number]): Point[] => path.map(({X, Y}): Point => [X / Unit, Y / Unit]);

	clipper.AddPaths(area, PolyType.ptSubject, true);
	clipper.Execute(ClipType.ctUnion, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);

	const pieces: {outer: Point[]; holes: Point[][]}[] = [];
	const visit = (node: any): void => {
		if (!node.IsHole() && node.Contour().length > 2 && Math.abs(Clipper.Area(node.Contour())) > minSize * Unit * Unit) {
			pieces.push({outer: toPoints(node.Contour()), holes: node.Childs().map((hole: any) => toPoints(hole.Contour()))});
		}

		node.Childs().forEach(visit);
	};

	tree.Childs().forEach(visit);

	return pieces;
}
