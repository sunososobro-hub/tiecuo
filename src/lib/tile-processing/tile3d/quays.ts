import {getArea, getPieces, getStrip, grow, intersect, subtract, unite, Area} from "~/lib/tile-processing/tile3d/taiwan/polygons";
import VectorArea, {VectorAreaRing, VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

// The ground of harbours is concrete (#655). OpenStreetMap seldom draws a quay, but it does draw the basin the boats lie
// in, the port and its breakwaters: layer `harbour` of our tiles (tools/map/profile.py). Older tiles have no such layer, and
// there all stays as it was. Only what lies right beside a basin is concrete, up to the first walk or street (#1018).
// A port or quay is concrete and a breakwater is rock, unless its surface tag says otherwise; tiles that do not say which is
// which (cut before #1018) have concrete on both.
// All sizes are in meters

type Point = [number, number];
type Ground = Pick<VectorAreaDescriptor, 'type' | 'surface'>;

/** What a piece of harbour land is made of: its surface tag first, then what it is */
export function getHarbourGround({harbourType, surface}: VectorAreaDescriptor): Ground | null {
	if (Object.prototype.hasOwnProperty.call(Surfaces, surface)) {
		return Surfaces[surface];
	}

	return {type: harbourType === 'breakwater' ? 'rock' : 'quay'};
}

const TileSize = 611.4962158203125;
/** From the water of a basin this much land is quay, up to the first walk or street (#1018) */
const QuayWidth = 10;
/** A walk without a width of its own: it has its own ground, and the quay ends at it */
const WalkWidth = 2;
/** Streets a quay does not go across. The service roads of a harbour run on it */
const Streets = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'];
/** What the map draws on the land there stays as it is. Lawns, sand and pitches are laid over the concrete anyway */
const Kept = ['water', 'forest', 'shrubbery', 'farmland'];
/** The ground a surface tag asks for on the land of a harbour; `null` leaves it as the map has it. `quay` is paved */
const Surfaces: Record<string, Ground | null> = {
	concrete: {type: 'quay', surface: 'concrete'},
	asphalt: {type: 'quay', surface: 'asphalt'},
	paving_stones: {type: 'quay', surface: 'paving_stones'},
	rock: {type: 'rock'},
	gravel: {type: 'rock'},
	sand: {type: 'sand'},
	grass: {type: 'grass'},
	ground: null,
	dirt: null,
	earth: null,
	unpaved: null
};
/** Specks left over between two outlines, square meters */
const MinSize = 4;

/** @returns the areas without the ones of the harbour, and with the ground that belongs to them, in tile units */
export default function layQuays({areas, polylines}: Pick<VectorFeatureCollection, 'areas' | 'polylines'>, scale: number): VectorArea[] {
	const harbours = areas.filter(({descriptor}) => descriptor.type === 'harbour');

	if (harbours.length === 0) {
		return areas;
	}

	const rest = areas.filter(({descriptor}) => descriptor.type !== 'harbour');
	const toArea = ({rings}: VectorArea): Area => {
		const get = (wanted: VectorAreaRingType): Area => getArea(
			rings.filter(({type}) => type === wanted).map(({nodes}) => nodes.map((n): Point => [n.x / scale, n.y / scale]))
		);

		return subtract(get(VectorAreaRingType.Outer), get(VectorAreaRingType.Inner));
	};
	const collect = (list: VectorArea[]): Area => unite(...list.map(toArea));

	const basins = collect(harbours.filter(({descriptor}) => descriptor.harbourKind === 'basin'));
	const land = harbours.filter(({descriptor}) => descriptor.harbourKind !== 'basin');
	const borders = unite(...polylines
		.filter(({descriptor: {pathType, roadClass}, nodes}) =>
			(pathType === 'footway' || (pathType === 'roadway' && Streets.includes(roadClass))) && nodes.length > 1)
		.map(({descriptor, nodes}) => getStrip(
			nodes.map((n): Point => [n.x / scale, n.y / scale]),
			descriptor.width || (descriptor.pathType === 'footway' ? WalkWidth : 6)
		)));

	// The land of the harbour, by what it is made of
	const grounds = new Map<string, {ground: Ground | null; list: VectorArea[]}>();

	for (const area of land) {
		const ground = getHarbourGround(area.descriptor);
		const key = ground ? `${ground.type}/${ground.surface ?? ''}` : '';

		if (!grounds.has(key)) {
			grounds.set(key, {ground, list: []});
		}

		grounds.get(key).list.push(area);
	}

	const side = TileSize / scale;
	const tile = getArea([[[0, 0], [side, 0], [side, side], [0, side]]]);
	const kept = collect(rest.filter(({descriptor}) => Kept.includes(descriptor.type)));
	// Without what lies behind a walk or a street: it does not touch the basin any more
	const shore = grow(basins, 0.5);
	const quays = getPieces(subtract(grow(basins, QuayWidth), unite(borders, collect(land))))
		.map(({outer, holes}) => subtract(getArea([outer]), getArea(holes)))
		.filter(piece => intersect(piece, shore).length > 0);
	const toRing = (points: Point[], type: VectorAreaRingType): VectorAreaRing => ({
		type,
		nodes: [...points, points[0]].map(([x, z]) => (
			{type: 'node', osmReference: null, descriptor: null, x: x * scale, y: z * scale, rotation: 0}
		))
	});
	const lay = (ground: Area, descriptor: VectorAreaDescriptor): VectorArea[] =>
		getPieces(intersect(subtract(ground, kept), tile), MinSize).map(({outer, holes}): VectorArea => ({
			type: 'area',
			osmReference: null,
			descriptor,
			rings: [toRing(outer, VectorAreaRingType.Outer), ...holes.map(hole => toRing(hole, VectorAreaRingType.Inner))]
		}));

	// The band along the basin and the plain concrete land are one piece of ground, so no seam runs between them
	const concrete = 'quay/';

	if (!grounds.has(concrete)) {
		grounds.set(concrete, {ground: {type: 'quay'}, list: []});
	}

	// A breakwater lies on top of what a port around it is made of
	const breakwaters = collect(land.filter(({descriptor}) => descriptor.harbourType === 'breakwater'));

	return rest.concat(Array.from(grounds, ([key, {ground, list}]) => {
		if (!ground) {
			return [];
		}

		const own = list.filter(({descriptor}) => descriptor.harbourType === 'breakwater');
		const other = subtract(collect(list.filter(area => !own.includes(area))), breakwaters);
		const all = unite(other, collect(own), ...(key === concrete ? quays : []));

		return lay(all, {...ground, ...(ground.type === 'quay' ? {} : {quayEdge: true})});
	}).flat());
}

/** Points along the edges of quays, close enough together for `getTownMap`: the bank beside them is a concrete wall */
export function getQuayEdges(areas: VectorArea[], scale: number, step: number = 10): Point[][] {
	return areas.filter(({descriptor}) => descriptor.type === 'quay' || descriptor.quayEdge).flatMap(({rings}) => rings.map(({nodes}) =>
		nodes.slice(1).flatMap((b, i) => {
			const a = nodes[i];
			const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / scale / step) || 1;

			return Array.from({length: count}, (_, k): Point => [a.x + (b.x - a.x) * k / count, a.y + (b.y - a.y) * k / count]);
		})
	));
}
