import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

// What stands on the sidewalks (#222): street lamps, transformer cabinets, post boxes, and cones that keep a space free before a
// house. Only on paved ground (sidewalks.ts), never on a road. All sizes are in meters

export type RoadsideType = 'streetLamp' | 'transformerBox' | 'mailboxPair' | 'trafficCone';

interface Kind {
	type: RoadsideType;
	/** One place every so often, and the share of those places that is taken */
	spacing: number;
	share: number;
	/** From the edge of the asphalt */
	offset: number;
	/** Room to anything else that stands there */
	clearance: number;
	/** Half of its width along the road and across it, which has to lie on paved ground */
	size: [number, number];
	/** Only along these roads; lanes have no sidewalk */
	isOnLanes: boolean;
	/** Faces the road, or the people on the sidewalk */
	facesRoad: boolean;
}

/** The first ones choose their places first */
const Kinds: Kind[] = [
	{type: 'streetLamp', spacing: 32, share: 1, offset: 0.55, clearance: 2.2, size: [0.2, 0.2], isOnLanes: false, facesRoad: true},
	{type: 'transformerBox', spacing: 58, share: 0.45, offset: 0.85, clearance: 1.6, size: [0.9, 0.5], isOnLanes: false, facesRoad: false},
	{type: 'mailboxPair', spacing: 170, share: 0.35, offset: 0.75, clearance: 1.3, size: [0.65, 0.3], isOnLanes: false, facesRoad: false},
	{type: 'trafficCone', spacing: 21, share: 0.3, offset: 0.5, clearance: 0.9, size: [0.2, 0.2], isOnLanes: true, facesRoad: true}
];
const MainRoads = ['primary', 'secondary', 'tertiary'];
const CornerClearance = 7;
const WallClearance = 0.5;

type Point = [number, number];

export interface RoadsideRoad {
	points: Point[];
	halfWidth: number;
	roadClass: string | null;
	id: number;
}

export interface RoadsideThing {
	type: RoadsideType;
	x: number;
	z: number;
	rotation: number;
}

/** 0 to 1, the same for the same place every time */
function getChance(x: number, z: number, salt: number): number {
	const value = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233 + salt * 37.719) * 43758.5453;

	return value - Math.floor(value);
}

/** `paved` and `walls` are closed outlines, `taken` what already stands. The middle of the bay counts for a parked scooter */
export default function getRoadside(
	roads: RoadsideRoad[], paved: Point[][], walls: Point[][], taken: {x: number; z: number}[], size: number
): RoadsideThing[] {
	const ground = new Grid<Point[]>();
	const segments = new Grid<{a: Point; b: Point; reach: number}>();
	const houses = new Grid<Point[]>();
	const standing = new Grid<{x: number; z: number}>();
	const things: RoadsideThing[] = [];

	paved.forEach(outline => ground.addAround(outline, outline, 0));
	walls.forEach(outline => houses.addAround(outline, outline, WallClearance));
	taken.forEach(other => standing.add(other, other.x, other.z, other.x, other.z));

	for (const {points, halfWidth, roadClass} of roads) {
		if (roadClass !== null) {
			points.slice(1).forEach((b, i) => segments.addAround({a: points[i], b, reach: halfWidth}, [points[i], b], halfWidth));
		}
	}

	const getGap = (x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number => {
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

		return Math.hypot(ax + dx * t - x, az + dz * t - z);
	};
	const isPaved = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < size && z < size &&
		Array.from(ground.find(x, z, x, z)).some(outline => isInsidePolygon(x, z, outline)) &&
		!Array.from(segments.find(x, z, x, z)).some(({a, b, reach}) => getGap(x, z, a, b) < reach) &&
		!Array.from(houses.find(x, z, x, z)).some(outline => isInsidePolygon(x, z, outline) ||
			outline.slice(1).some((b, i) => getGap(x, z, outline[i], b) < WallClearance));

	for (const [salt, kind] of Kinds.entries()) {
		const {type, spacing, share, clearance, size: [along, across], facesRoad} = kind;

		for (const road of roads) {
			if (road.roadClass === null || !kind.isOnLanes && !MainRoads.includes(road.roadClass)) {
				continue;
			}

			// Utility poles take the side where the id is even, street trees and lamps the other one
			const side = (road.id % 2 === 0 ? -1 : 1) * (type === 'streetLamp' ? 1 : -1);
			const offset = road.halfWidth + kind.offset;
			let position = CornerClearance + salt * 3;

			for (let i = 0; i < road.points.length - 1; i++) {
				const [[ax, az], [bx, bz]] = [road.points[i], road.points[i + 1]];
				const length = Math.hypot(bx - ax, bz - az);
				const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
				const [nx, nz] = [-dz * side, dx * side];

				for (; position < length; position += spacing) {
					const x = ax + dx * position + nx * offset;
					const z = az + dz * position + nz * offset;
					const fits = [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]
						.every(([u, v]) => isPaved(x + dx * u * along + nx * v * across, z + dz * u * along + nz * v * across));

					if (
						!fits || getChance(x, z, salt) >= share ||
						Array.from(standing.find(x - clearance, z - clearance, x + clearance, z + clearance))
							.some(other => Math.hypot(other.x - x, other.z - z) < clearance)
					) {
						continue;
					}

					const thing = {type, x, z, rotation: facesRoad ? Math.atan2(-nx, -nz) : Math.atan2(nx, nz)};

					things.push(thing);
					standing.add(thing, x, z, x, z);
				}

				position -= length;
			}
		}
	}

	return things;
}
