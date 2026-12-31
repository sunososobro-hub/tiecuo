import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import type {Point, ShutterPanel} from "./shopFront";

const Metal = ExtrudedTextures.RoofMetal;
const Rail = 0.065;
const TrackDepth = 0.042;
const HoodHeight = 0.17;
const BottomRail = 0.055;

type Vertex = [number, number, number];
interface Panel {
	position: number[];
	normal: number[];
	uv: number[];
	color: number;
	textureId: number;
}

/** Keep the guides and hood in the same batch as the wall. Depth is measured out from the curtain. */
export default function arcadeShutter(
	{a, b, bottomA, bottomB, top, normal, color}: ShutterPanel, scale: number
): Panel[] {
	const width = Math.hypot(b[0] - a[0], b[1] - a[1]) / scale;
	const rail = Math.min(Rail, width / 5);
	const right = width - rail;
	const bottom = (x: number): number => bottomA + (bottomB - bottomA) * x / width;
	const point = (x: number, y: number, depth: number): Vertex => [
		a[0] + (b[0] - a[0]) * x / width + normal[0] * depth * scale,
		y,
		a[1] + (b[1] - a[1]) * x / width + normal[1] * depth * scale
	];

	const panel = (corners: Vertex[], facing: Vertex, tint: number, uv: Point[]): Panel => {
		const triangles = [1, 0, 3, 1, 3, 2];

		return {
			position: triangles.flatMap(i => corners[i]),
			normal: facing,
			uv: triangles.flatMap(i => uv[i]),
			color: tint,
			textureId: Metal
		};
	};
	const strip = (left: number, end: number, lowA: number, lowB: number, highA: number, highB: number,
		depth: number, tint: number, curtain = false): Panel => panel([
		point(left, lowA, depth), point(end, lowB, depth), point(end, highB, depth), point(left, highA, depth)
	], [normal[0], 0, normal[1]], tint, curtain ? [
		[lowA / 1.2, 0], [lowB / 1.2, (end - left) / 2.4], [highB / 1.2, (end - left) / 2.4], [highA / 1.2, 0]
	] : [[0.19, 0], [0.23, 0], [0.23, 0.8], [0.19, 0.8]]);
	const jamb = (x: number, inward: number): Panel => {
		const start = inward > 0 ? TrackDepth : 0;
		const end = TrackDepth - start;

		return panel([
			point(x, bottom(x), start), point(x, bottom(x), end),
			point(x, top - HoodHeight, end), point(x, top - HoodHeight, start)
		], [-normal[1] * inward, 0, normal[0] * inward], 0x484540, [[0, 0], [0.03, 0], [0.03, 1], [0, 1]]);
	};
	const hood = top - HoodHeight;

	return [
		strip(rail, right, bottom(rail), bottom(right), hood, hood, 0, color, true),
		strip(0, rail, bottomA, bottom(rail), hood, hood, TrackDepth, 0x7B7671),
		strip(right, width, bottom(right), bottomB, hood, hood, TrackDepth, 0x7B7671),
		jamb(rail, 1), jamb(right, -1),
		strip(rail, right, bottom(rail), bottom(right), bottom(rail) + BottomRail,
			bottom(right) + BottomRail, 0.018, 0x63534A),
		strip(0, width, hood, hood, top, top, TrackDepth, 0x8D8980),
		panel([
			point(0, hood, 0), point(width, hood, 0), point(width, hood, TrackDepth), point(0, hood, TrackDepth)
		], [0, -1, 0], 0x514D45, [[0, 0], [1, 0], [1, 0.04], [0, 0.04]])
	];
}
