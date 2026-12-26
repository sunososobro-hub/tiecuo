import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import MathUtils from "~/lib/math/MathUtils";
import SeededRandom from "~/lib/math/SeededRandom";
import {isInsidePolygon, segmentTouchesBox} from "~/lib/tile-processing/tile3d/taiwan/geometry";
import {clip, CompoundReach, getCompoundOutlines, isInCompound, isPlain} from "~/lib/tile-processing/tile3d/taiwan/rowHouses";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {MappedLot} from "~/lib/tile-processing/tile3d/taiwan/mappedHouses";

// Busy streets that look like streets from the ground: the buildings drawn along them become an unbroken row of
// townhouses with arcades, all on one line beside the road (docs/map-rules.md). What reaches further back than a
// townhouse stays as it is. All sizes are in meters

/** Luzhou district as a box (it takes in a little of its neighbours), issue #91 */
export const StreetArea = {south: 25.0750, north: 25.1000, west: 121.4550, east: 121.4880};

/** The first street, which the owner has seen and likes: styled whether it passes for busy or not */
const ApprovedArea = {south: 25.0785, north: 25.0825, west: 121.4775, east: 121.4830};

const TileSize = 611.4962158203125;
const StreetClasses = ['trunk', 'primary', 'secondary', 'tertiary'];
/** From the edge of the road to the columns of the arcades: room for a scooter parked across */
export const StreetStrip = 2.2;
const SidewalkGap = 0.1;
/** A building this near to the edge of the road stands along the street */
const MaxFacadeDistance = 10;
/** Buildings of a school don't become shops, unless they are this near to the road */
const MaxCompoundFacadeDistance = 5;
const SampleStep = 1.5;
/** A road without tags for its width is drawn with two narrow lanes. The space between the buildings tells how many it has */
const LaneWidth = 3.2;
const WiderLanes = [6, 4];
const MinStrip = 1.6;
const MaxHalfStreet = 18;
/** A street is busy where, on both sides, buildings stand beside at least this share of it */
const BusyShare = 0.5;
/** Samples before and after a place which tell whether it is busy */
const BusyWindow = 32;
/** A shorter street says nothing about itself */
const MinBusyLength = 60;
const GridCell = 20;
/** Pavement along the whole street, a bit under the houses, in pieces of this length */
const PavementPiece = 6;
const PavementUnderHouse = 1.5;
/** Gaps up to this many samples between two buildings of a row are closed */
const MaxGapSamples = 4;
const RoadGap = 0.3;
/** Side roads and paths may touch the back of a house, by the inaccuracy of the map */
const BackSlack = 1.5;
const ArcadeDepth = 3.2;
const NeighborSlack = 0.3;
const MaxLevels = 5;
const MinRemainingArea = 25;
const MinRemainingDepth = 4;
const MaxJoinAngle = Math.PI / 6;
/** Kinds which are shops with flats above in a Taiwanese street */
const StreetKinds = ['apartments', 'commercial', 'retail', 'mixed', 'shop'];

type Point = [number, number];

interface Outline {
	area: VectorArea;
	points: Point[];
}

interface Road {
	points: Point[];
	halfWidth: number;
	roadClass: string;
	id: number;
}

interface JoinedRoad extends Road {
	/** Of all the pieces */
	ids: number[];
}

export interface StreetRows {
	/** Buildings to extrude: without those that stand where the row is */
	areas: VectorArea[];
	polylines: VectorPolyline[];
	lots: MappedLot[];
	/** Outlines of the new houses, for everything that has to keep clear of walls */
	lotAreas: VectorArea[];
}

const same = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1;

/** The map cuts a street into pieces at every crossing and change of tags: put them together again */
export function joinRoads(roads: Road[]): JoinedRoad[] {
	const left = roads.slice().sort((a, b) => a.id - b.id);
	const joined: JoinedRoad[] = [];

	while (left.length > 0) {
		const first = left.shift();
		const road: JoinedRoad = {...first, ids: [first.id]};
		let isGrowing = true;

		while (isGrowing) {
			isGrowing = false;

			for (const atEnd of [true, false]) {
				const points = atEnd ? road.points : road.points.slice().reverse();
				const [before, end] = points.slice(-2);
				const index = left.findIndex(other => {
					const next = same(other.points[0], end) ? other.points :
						(same(other.points[other.points.length - 1], end) ? other.points.slice().reverse() : null);

					if (!next || other.roadClass !== road.roadClass) {
						return false;
					}

					const turn = Math.atan2(next[1][1] - end[1], next[1][0] - end[0]) - Math.atan2(end[1] - before[1], end[0] - before[0]);

					return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < MaxJoinAngle;
				});

				if (index >= 0) {
					const [other] = left.splice(index, 1);
					const next = same(other.points[0], end) ? other.points : other.points.slice().reverse();
					const all = points.concat(next.slice(1));

					road.points = atEnd ? all : all.reverse();
					road.halfWidth = Math.max(road.halfWidth, other.halfWidth);
					road.ids.push(other.id);
					isGrowing = true;
				}
			}
		}

		joined.push(road);
	}

	return joined;
}

function getArea(points: Point[]): number {
	return Math.abs(points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2);
}

function toArea(points: Point[], area: VectorArea, scale: number, type: 'building' | 'pavement' = 'building'): VectorArea {
	return {
		type: 'area',
		osmReference: area?.osmReference ?? null,
		descriptor: area ? {...area.descriptor, ombb: undefined, poi: undefined} : {type},
		rings: [{
			type: VectorAreaRingType.Outer,
			nodes: points.concat([points[0]]).map(([x, y]) => (
				{type: 'node', osmReference: null, descriptor: null, x: x * scale, y: y * scale, rotation: 0}
			))
		}]
	};
}

const toLocal = ({x, z, fx, fz}: MappedLot, [px, pz]: Point): Point => (
	[(px - x) * fz - (pz - z) * fx, (px - x) * fx + (pz - z) * fz]
);
const getCorners = ({x, z, fx, fz}: MappedLot, slack: number = 0): Point[] => (
	[[-1, 0], [1, 0], [1, -1], [-1, -1]].map(([u, v]) => {
		const [lx, lz] = [u * (HouseWidth / 2 - slack), v === 0 ? -slack : slack - HouseDepth];
		return <Point>[x + fz * lx + fx * lz, z - fx * lx + fz * lz];
	})
);

function touchesLot(lot: MappedLot, points: Point[], slack: number): boolean {
	const local = points.map(p => toLocal(lot, p));

	return local.some((a, i) => {
		const b = local[(i + 1) % local.length];
		return segmentTouchesBox(...a, ...b, HouseWidth / 2 - slack, slack - HouseDepth, -slack);
	}) || isInsidePolygon(0, -HouseDepth / 2, local);
}

interface Walk {
	length: number;
	frame: (s: number, span: number, side: number) => {middle: Point; normal: Point};
}

/** Walks along a road: a point, and the direction away from the road on one side. `span` smooths the bends */
function createWalk(points: Point[]): Walk {
	const starts = [0];
	points.slice(1).forEach((p, i) => starts.push(starts[i] + Math.hypot(p[0] - points[i][0], p[1] - points[i][1])));
	const length = starts[starts.length - 1];
	const at = (s: number): Point => {
		const found = starts.findIndex(start => start >= s);
		const i = found < 0 ? starts.length - 1 : Math.max(1, found);
		const t = (s - starts[i - 1]) / (starts[i] - starts[i - 1] || 1);

		return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t];
	};

	return {
		length,
		frame: (s: number, span: number, side: number): {middle: Point; normal: Point} => {
			const [a, b] = [at(Math.max(0, s - span / 2)), at(Math.min(length, s + span / 2))];
			const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;

			return {
				middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
				normal: [-(b[1] - a[1]) / d * side, (b[0] - a[0]) / d * side]
			};
		}
	};
}

type Find<T> = (minX: number, minZ: number, maxX: number, maxZ: number) => T[];

/** Outlines by the squares they reach into, so that a district full of buildings stays fast */
function createIndex<T>(items: T[], getPoints: (item: T) => Point[]): Find<T> {
	const cells = new Map<number, T[]>();
	const cell = (v: number): number => Math.floor(v / GridCell);
	const key = (i: number, j: number): number => i * 100003 + j;

	for (const item of items) {
		const [xs, zs] = [0, 1].map(k => getPoints(item).map(p => p[k]));

		for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i++) {
			for (let j = cell(Math.min(...zs)); j <= cell(Math.max(...zs)); j++) {
				const list = cells.get(key(i, j));

				if (list) {
					list.push(item);
				} else {
					cells.set(key(i, j), [item]);
				}
			}
		}
	}

	return (minX: number, minZ: number, maxX: number, maxZ: number): T[] => {
		const found: T[] = [];

		for (let i = cell(minX); i <= cell(maxX); i++) {
			for (let j = cell(minZ); j <= cell(maxZ); j++) {
				found.push(...cells.get(key(i, j)) ?? []);
			}
		}

		return found;
	};
}

interface Sides {
	/** Per sample: whether the street is busy there */
	busy: boolean[];
	/** From the middle of the road to the buildings, where there are any */
	distances: number[];
}

interface Place {
	isInArea: (point: Point) => boolean;
	isApproved: (point: Point) => boolean;
	/** Of the tile: buildings beyond it are not known here */
	size: number;
}

/** Looks along both sides of a road for buildings */
function lookAlong({length, frame}: Walk, findBuildings: Find<Point[]>, {isInArea, isApproved, size}: Place): Sides {
	const distances: number[] = [];
	const count = Math.floor(length / SampleStep) + 1;
	// Per side and sample: a building, none, or null where the next tile would have to tell
	const sides = [1, -1].map(side => Array.from({length: count}, (_, i): boolean => {
		const {middle, normal} = frame(i * SampleStep, HouseWidth, side);
		const at = (d: number): Point => [middle[0] + normal[0] * d, middle[1] + normal[1] * d];

		if (!isInArea(middle)) {
			return false;
		}

		for (let d = 2; d <= MaxHalfStreet; d++) {
			const [x, z] = at(d);

			if (findBuildings(x, z, x, z).some(b => isInsidePolygon(x, z, b))) {
				distances.push(d);
				return true;
			}
		}

		return at(MaxHalfStreet).some(v => v < 0 || v >= size) ? null : false;
	}));
	const busy = Array.from({length: count}, (_, i) => {
		if (isApproved(frame(i * SampleStep, HouseWidth, 1).middle)) {
			return true;
		}

		const around = sides.map(hits => hits.slice(Math.max(0, i - BusyWindow), i + BusyWindow + 1).filter(v => v !== null));

		return length >= MinBusyLength && around.some(known => known.length > 0) &&
			around.every(known => known.filter(v => v).length >= known.length * BusyShare);
	});

	return {busy, distances};
}

/** As many lanes as fit between the buildings on both sides, for roads that have no width on the map */
function widenStreets(
	polylines: VectorPolyline[],
	findBuildings: Find<Point[]>,
	toPoints: (nodes: {x: number; y: number}[]) => Point[],
	place: Place
): VectorPolyline[] {
	const isStreet = ({descriptor: d}: VectorPolyline): boolean => d.type === 'path' && d.pathType === 'roadway' &&
		StreetClasses.includes(d.roadClass) && d.lanesBackward > 0 && d.width === (d.lanesForward + d.lanesBackward) * 3;
	const streets = polylines.filter(isStreet).map(p => ({
		points: toPoints(p.nodes), halfWidth: p.descriptor.width / 2, roadClass: p.descriptor.roadClass, id: p.osmReference?.id || 0
	}));
	const lanesByPiece = new Map<number, number>();

	for (const street of joinRoads(streets)) {
		const {busy, distances} = lookAlong(createWalk(street.points), findBuildings, place);

		if (busy.filter(v => v).length < busy.length * BusyShare) {
			continue;
		}

		const median = distances.sort((a, b) => a - b)[Math.floor(distances.length / 2)] ?? 0;
		const lanes = WiderLanes.find(n => n * LaneWidth / 2 + MinStrip <= median && n * LaneWidth / 2 > street.halfWidth);

		if (lanes) {
			for (const id of street.ids) {
				lanesByPiece.set(id, lanes);
			}
		}
	}

	const extra = new Map<string, number>();
	const getKey = (p: VectorPolyline): string => [p.nodes[0], p.nodes[p.nodes.length - 1]].flatMap(n => [n.x, n.y]).map(Math.round).join();

	for (const p of polylines) {
		if (isStreet(p) && lanesByPiece.has(p.osmReference?.id || 0)) {
			extra.set(getKey(p), lanesByPiece.get(p.osmReference?.id || 0) * LaneWidth - p.descriptor.width);
		}
	}

	return polylines.map(p => {
		const more = p.descriptor.type === 'path' && extra.get(getKey(p));

		if (!more) {
			return p;
		}

		const descriptor = {...p.descriptor, width: p.descriptor.width + more};

		if (p.descriptor.pathType === 'roadway') {
			const lanes = lanesByPiece.get(p.osmReference?.id || 0);
			descriptor.lanesForward = descriptor.lanesBackward = lanes / 2;
			descriptor.isRoadwayMarked = true;
		}

		return {...p, descriptor};
	});
}

export default function createStreetRows(
	areas: VectorArea[],
	drawnPolylines: VectorPolyline[],
	tileX: number,
	tileY: number,
	mercatorScale: number
): StreetRows {
	const origin = MathUtils.tile2meters(tileX, tileY + 1, 16);
	const end = MathUtils.tile2meters(tileX + 1, tileY, 16);
	const [low, high] = [MathUtils.meters2degrees(origin.x, origin.y), MathUtils.meters2degrees(end.x, end.y)];
	const [south, north] = [Math.min(low.lat, high.lat), Math.max(low.lat, high.lat)];

	if (south > StreetArea.north || north < StreetArea.south || low.lon > StreetArea.east || high.lon < StreetArea.west) {
		return {areas, polylines: drawnPolylines, lots: [], lotAreas: []};
	}

	const size = TileSize / mercatorScale;
	const toPoints = (nodes: {x: number; y: number}[]): Point[] => nodes.map(n => [n.x / mercatorScale, n.y / mercatorScale]);
	const isInside = ([x, z]: Point, box: typeof StreetArea): boolean => {
		const {lat, lon} = MathUtils.meters2degrees(origin.x + x * mercatorScale, origin.y + z * mercatorScale);

		return lat >= box.south && lat <= box.north && lon >= box.west && lon <= box.east;
	};
	const isInStreetArea = (point: Point): boolean => isInside(point, StreetArea);
	const place: Place = {isInArea: isInStreetArea, isApproved: point => isInside(point, ApprovedArea), size};

	const buildings = areas.filter(a => a.descriptor.type === 'building' && a.rings.length > 0).map(a => toPoints(a.rings[0].nodes));
	const findBuildings = createIndex(buildings, points => points);
	const polylines = widenStreets(drawnPolylines, findBuildings, toPoints, place);
	const paths = polylines.filter(p => p.descriptor.type === 'path' && p.nodes.length > 1);
	const roadways = paths.filter(p => p.descriptor.pathType === 'roadway');
	const obstacles = paths.filter(p => p.descriptor.pathType === 'roadway' || p.descriptor.pathType === 'footway').map(p => ({
		points: toPoints(p.nodes),
		isRoad: p.descriptor.pathType === 'roadway',
		reach: (p.descriptor.width || 2) / 2 + RoadGap
	}));
	// Sidewalks drawn with the road are wider paths over the same points
	const getKey = (points: Point[]): string => [points[0], points[points.length - 1]].flat().map(Math.round).join();
	const widest = new Map<string, number>();

	for (const p of paths) {
		const key = getKey(toPoints(p.nodes));
		widest.set(key, Math.max(widest.get(key) ?? 0, (p.descriptor.width || 2) / 2));
	}

	const compounds = getCompoundOutlines(areas, mercatorScale);
	const replaceable: (Outline & {inCompound: boolean})[] = [];
	const kept: Outline[] = [];

	for (const area of areas) {
		const {descriptor: d, rings} = area;

		if (!['building', 'buildingPart', 'water'].includes(d.type) || rings.length === 0) {
			continue;
		}

		const points = toPoints(rings[0].nodes);

		if (points.length > 1 && same(points[0], points[points.length - 1])) {
			points.pop();
		}

		const kind = StreetKinds.includes(d.buildingKind) ? undefined : d.buildingKind;

		if (rings.length === 1 && points.length > 2 && area.osmReference && !(d.buildingLevels > MaxLevels) &&
			isPlain({...d, buildingKind: kind})) {
			const center: Point = [
				points.reduce((s, p) => s + p[0], 0) / points.length * mercatorScale,
				points.reduce((s, p) => s + p[1], 0) / points.length * mercatorScale
			];

			replaceable.push({area, points, inCompound: isInCompound(center, compounds, roadways, CompoundReach * mercatorScale)});
		} else {
			kept.push({area, points});
		}
	}

	const findReplaceable = createIndex(replaceable, o => o.points);
	const findKept = createIndex(kept, o => o.points);
	const lots: MappedLot[] = [];
	const pavement: VectorArea[] = [];

	const fits = (lot: MappedLot): boolean => {
		if (lot.x < 0 || lot.z < 0 || lot.x >= size || lot.z >= size || !isInStreetArea([lot.x, lot.z])) {
			return false;
		}

		for (const {points, isRoad, reach} of obstacles) {
			// People walk through arcades: a path may run there, but not through a shop
			const front = isRoad ? reach : -ArcadeDepth;
			const local = points.map(p => toLocal(lot, p));

			if (local.some((b, i) => i > 0 && segmentTouchesBox(
				...local[i - 1], ...b, HouseWidth / 2 + (isRoad ? reach : 0), BackSlack - HouseDepth - (isRoad ? reach : 0), front
			))) {
				return false;
			}
		}

		const reach = HouseDepth + HouseWidth;

		return !findKept(lot.x - reach, lot.z - reach, lot.x + reach, lot.z + reach)
			.some(({points}) => touchesLot(lot, points, NeighborSlack)) &&
			!lots.some(other => Math.hypot(other.x - lot.x, other.z - lot.z) < HouseDepth * 2.2 &&
				touchesLot(lot, getCorners(other, NeighborSlack), NeighborSlack));
	};

	const roads = joinRoads(roadways.filter(p => StreetClasses.includes(p.descriptor.roadClass)).map(p => ({
		points: toPoints(p.nodes),
		halfWidth: (p.descriptor.width || 2) / 2,
		roadClass: p.descriptor.roadClass,
		id: p.osmReference?.id || 0
	}))).sort((a, b) => b.halfWidth - a.halfWidth || a.id - b.id);

	for (const {points, halfWidth} of roads) {
		const walk = createWalk(points);
		const {length, frame} = walk;
		const {busy} = lookAlong(walk, findBuildings, place);

		if (!busy.includes(true)) {
			continue;
		}

		const edge = Math.max(halfWidth + StreetStrip, (widest.get(getKey(points)) ?? 0) + SidewalkGap);

		for (const side of [1, -1]) {
			const samples = Array.from({length: Math.floor(length / SampleStep) + 1}, (_, i) => {
				const {middle, normal} = frame(i * SampleStep, HouseWidth, side);

				for (let d = -1; d <= MaxFacadeDistance; d++) {
					const [x, z] = [0, 1].map(k => middle[k] + normal[k] * (halfWidth + d));

					if (findReplaceable(x, z, x, z).some(({points, inCompound}) => (
						!(inCompound && d > MaxCompoundFacadeDistance) && isInsidePolygon(x, z, points)
					))) {
						return true;
					}
				}

				return false;
			});

			for (let i = 0, last = -1; i < samples.length; i++) {
				if (samples[i]) {
					if (last >= 0 && i - last - 1 <= MaxGapSamples) {
						samples.fill(true, last, i);
					}

					last = i;
				}
			}

			busy.forEach((isBusy, i) => samples[i] = samples[i] && isBusy);

			for (let s = PavementPiece / 2; s < length; s += PavementPiece) {
				const {middle, normal} = frame(s, PavementPiece, side);
				const isBuiltUp = samples.slice(Math.max(0, Math.floor(s / SampleStep) - 8), Math.ceil(s / SampleStep) + 9).some(v => v);

				if (!isBuiltUp || !isInStreetArea(middle) || Math.min(...middle) < 0 || Math.max(...middle) >= size) {
					continue;
				}

				const corners = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => {
					const along = u * (PavementPiece / 2 + 0.2) * side;
					const out = v === 0 ? edge + PavementUnderHouse : halfWidth - 0.3;

					return <Point>[
						middle[0] + normal[0] * out + normal[1] * along,
						middle[1] + normal[1] * out - normal[0] * along
					];
				});
				pavement.push(toArea(corners, null, mercatorScale, 'pavement'));
			}

			for (let s = HouseWidth / 2; s <= length - HouseWidth / 2;) {
				const {middle, normal} = frame(s, HouseWidth, side);
				const [x, z] = [0, 1].map(k => middle[k] + normal[k] * edge);
				const lot: MappedLot = {
					id: Math.floor(Math.abs(x * 131 + z * 17)) + 1, x, z, fx: -normal[0], fz: -normal[1], strip: edge - halfWidth
				};
				const hasBuilding = [-1, 0, 1].every(k => samples[Math.round(s / SampleStep) + k] !== false);

				if (hasBuilding && fits(lot)) {
					lots.push(lot);
					s += HouseWidth;
				} else {
					s += 0.75;
				}
			}
		}
	}

	if (lots.length === 0) {
		return {areas, polylines: drawnPolylines, lots, lotAreas: []};
	}

	// A building under the row keeps only what is behind the new houses
	const changed = new Map<VectorArea, VectorArea[]>();

	for (const {area, points} of replaceable) {
		let rest = points;
		const [xs, zs] = [0, 1].map(k => points.map(p => p[k]));
		const reach = HouseDepth + HouseWidth;
		const [minX, maxX, minZ, maxZ] = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach];

		for (const lot of lots) {
			if (lot.x >= minX && lot.x <= maxX && lot.z >= minZ && lot.z <= maxZ && rest.length > 2 && touchesLot(lot, rest, NeighborSlack)) {
				const back = lot.x * lot.fx + lot.z * lot.fz - HouseDepth;
				rest = clip(rest, [lot.fx, lot.fz], back, -1);
				const depths = rest.map(p => -toLocal(lot, p)[1] - HouseDepth);
				const isWorthKeeping = rest.length > 2 && getArea(rest) >= MinRemainingArea && Math.max(...depths) >= MinRemainingDepth;
				changed.set(area, isWorthKeeping ? [toArea(rest, area, mercatorScale)] : []);
			}
		}
	}

	return {
		areas: areas.flatMap(area => changed.get(area) ?? [area]).concat(pavement),
		polylines,
		lots,
		lotAreas: lots.map(lot => toArea(getCorners(lot), null, mercatorScale))
	};
}

/** Where scooters stand in front of a house, across the strip: along the front, and how much each is turned */
export function getParkedScooters(id: number): {offset: number; turn: number}[] {
	const rnd = new SeededRandom(id * 7 + 3);
	const count = rnd.generate() < 0.2 ? 0 : 1 + Math.floor(rnd.generate() * 5);
	// A bay is this wide (`TaiwanTownHandler`)
	const pitch = 0.8;
	const start = -HouseWidth / 2 + 0.45 + rnd.generate() * (HouseWidth - 0.9 - (count - 1) * pitch);

	return Array.from({length: count}, (_, i) => ({offset: start + i * pitch, turn: (rnd.generate() - 0.5) * 0.06}));
}
