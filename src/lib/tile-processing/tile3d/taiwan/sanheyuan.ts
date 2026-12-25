import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

// A made-up farmhouse courtyard: three wings in a U, one low storey of red brick under tile. All sizes are in meters
const WallHeight = 3.2;
const RoofHeight = 1.6;
const WallColor = 0xA34A36;
const RoofColor = 0xB5452F;
const MinSide = 9;
const MaxSide = 40;
const MaxArea = 600;
/** Share of the box around the outline that the wings fill: less has no rooms, more has no yard */
const MinFill = 0.45;
const MaxFill = 0.8;

type Point = [number, number];

/** Is the outline a U: a back wing and two side wings with a yard between them? */
export function isSanheyuan(points: Point[]): boolean {
	let longest = 0;
	let angle = 0;

	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

		if (length > longest) {
			longest = length;
			angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
		}
	});

	const turned = points.map(([x, z]): Point => [
		x * Math.cos(angle) + z * Math.sin(angle),
		z * Math.cos(angle) - x * Math.sin(angle)
	]);
	const xs = turned.map(p => p[0]);
	const zs = turned.map(p => p[1]);
	const [minX, minZ] = [Math.min(...xs), Math.min(...zs)];
	const [width, depth] = [Math.max(...xs) - minX, Math.max(...zs) - minZ];
	const area = Math.abs(turned.reduce((sum, [x, z], i) => {
		const [nx, nz] = turned[(i + 1) % turned.length];
		return sum + x * nz - nx * z;
	}, 0) / 2);

	if (Math.min(width, depth) < MinSide || Math.max(width, depth) > MaxSide || area > MaxArea ||
		area < MinFill * width * depth || area > MaxFill * width * depth) {
		return false;
	}

	// The yard may open to any of the four sides. u runs along that side, v towards it
	return [0, 1, 2, 3].some(side => {
		const has = (u: number, v: number): boolean => {
			const [a, b] = [[u, v], [v, u], [u, 1 - v], [1 - v, u]][side];

			return isInsidePolygon(minX + a * width, minZ + b * depth, turned);
		};

		return !has(0.5, 0.8) && has(0.1, 0.8) && has(0.9, 0.8) && has(0.1, 0.15) && has(0.5, 0.15) && has(0.9, 0.15);
	});
}

export default function getSanheyuanStyle(descriptor: VectorAreaDescriptor): VectorAreaDescriptor {
	return {
		...descriptor,
		buildingLevels: 1,
		buildingHeight: WallHeight + RoofHeight,
		buildingRoofHeight: RoofHeight,
		buildingRoofType: 'hipped',
		buildingRoofMaterial: 'tiles',
		buildingRoofColor: RoofColor,
		buildingFacadeMaterial: 'brick',
		buildingFacadeColor: WallColor
	};
}
