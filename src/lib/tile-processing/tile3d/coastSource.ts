import Coast from "~/lib/earthworks/coast";
import {Rings} from "~/lib/earthworks/seaShare";
import {getArea, getRings, getStrip, intersect, round, subtract, unite, Area} from "~/lib/tile-processing/tile3d/taiwan/polygons";
import VectorArea, {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

// What the map has of a shore, for `lib/earthworks/coast` (#780): water, basins, ports, piers, and the roads over the water

type Point = [number, number];

const DeckPaths = ['roadway', 'railway', 'tramway'];
/** A road that only touches the water is not a bridge: what reaches out less than twice this goes. Meters */
const LeastDeck = 1.3;
/** Holes and specks of water smaller than this are errors of drawing. Square meters */
const LeastWater = 12;

type Outline = {points: Point[]; isHole: boolean}[];

/** Breakwaters the map has as lines, and groynes (#1081): no wall is drawn for them. Sea walls are left out */
export interface BarrierOnTile {
	kind: 'breakwater' | 'groyne';
	/** Meters, where the map has it */
	width?: number;
	line?: Point[];
	outline?: Outline;
}

/** The kinds of `seaBarrier` that are read for `ShoreOnTile.barriers` */
export const BarrierTypes = ['seaBreakwater', 'seaGroyne'];

/** The map of the shore on one tile, in the units of the tile in the middle */
export interface ShoreOnTile {
	water: Outline[];
	basins: Outline[];
	ports: Outline[];
	/** Also among `ports`: where the tetrapods go (tile3d/breakwaterArmour.ts) */
	breakwaters?: Outline[];
	/** Not among the others: what the tetrapods go on where no wall is (tile3d/breakwaterArmour.ts) */
	barriers?: BarrierOnTile[];
}

const toOutline = ({rings}: VectorArea): Outline => rings.map(({type, nodes}) => (
	{points: nodes.map((n): Point => [n.x, n.y]), isHole: type === VectorAreaRingType.Inner}
));

/** Before `layQuays`, which takes the harbours out */
export function getShoreOnTile({areas, seaBarriers = []}: Pick<VectorFeatureCollection, 'areas' | 'seaBarriers'>): ShoreOnTile {
	const pick = (isWanted: (area: VectorArea) => boolean): Outline[] => areas.filter(isWanted).map(toOutline);
	const barriers = seaBarriers.flatMap((barrier): BarrierOnTile[] => {
		const {barrierKind: kind, width} = barrier.descriptor;

		if (kind !== 'breakwater' && kind !== 'groyne') {
			return [];
		}

		return [{
			kind,
			...(width > 0 ? {width} : {}),
			...(barrier.type === 'area' ? {outline: toOutline(barrier)} : {line: barrier.nodes.map((n): Point => [n.x, n.y])})
		}];
	});

	return {
		...(barriers.length > 0 ? {barriers} : {}),
		water: pick(({descriptor}) => descriptor.type === 'water'),
		basins: pick(({descriptor}) => descriptor.type === 'harbour' && descriptor.harbourKind === 'basin'),
		ports: pick(({descriptor}) => descriptor.type === 'harbour' && descriptor.harbourKind !== 'basin'),
		breakwaters: pick(({descriptor}) => descriptor.type === 'harbour' && descriptor.harbourKind !== 'basin' && descriptor.harbourType === 'breakwater')
	};
}

export function moveShore(shore: ShoreOnTile, x: number, z: number): ShoreOnTile {
	const move = (outlines: Outline[]): Outline[] => outlines.map(outline =>
		outline.map(({points, isHole}) => ({points: points.map(([px, pz]): Point => [px + x, pz + z]), isHole})));

	const barriers = shore.barriers?.map(barrier => ({
		...barrier,
		...(barrier.line ? {line: barrier.line.map(([px, pz]): Point => [px + x, pz + z])} : {}),
		...(barrier.outline ? {outline: move([barrier.outline])[0]} : {})
	}));

	return {
		water: move(shore.water), basins: move(shore.basins), ports: move(shore.ports), breakwaters: move(shore.breakwaters ?? []),
		...(barriers ? {barriers} : {})
	};
}

/** @param around the same of the eight tiles around, moved to where they lie. getNatural: Mercator meters */
export default function getCoast(
	collection: Pick<VectorFeatureCollection, 'areas' | 'polylines'>,
	own: ShoreOnTile,
	around: ShoreOnTile[],
	getNatural: (x: number, z: number) => number,
	scale: number
): Coast | null {
	const all = [own, ...around];
	const toMeters = (points: Point[]): Point[] => points.map(([x, z]) => [x / scale, z / scale]);
	// Holes turn the other way, so a pond on an island in the sea is water again
	const toArea = (outline: Outline): Area => unite(outline.flatMap(({points, isHole}) => {
		const area = getArea([toMeters(points)]);

		return isHole ? area.map(path => [...path].reverse()) : area;
	}));
	const collect = (outlines: Outline[]): Area => unite(...outlines.map(toArea));
	const toTile = (area: Area): Rings => getRings(area).map(ring => ring.slice(1).map(([x, z]): Point => [x * scale, z * scale]));
	const water = collect(all.flatMap(tile => tile.water));

	if (water.length === 0) {
		return null;
	}

	const roads = collection.polylines
		.filter(({descriptor, nodes}) => descriptor.type === 'path' && DeckPaths.includes(descriptor.pathType) && nodes.length > 1)
		.map(({descriptor, nodes}) => getStrip(nodes.map((n): Point => [n.x / scale, n.y / scale]), (descriptor.width || 6) + 2));
	const piers = collection.areas
		.filter(({descriptor}) => descriptor.type === 'pavement')
		.map(area => toArea(toOutline(area)));
	const decks = round(intersect(unite(...roads, ...piers), water), LeastDeck);

	return Coast.create({
		water: toTile(subtract(water, decks)).filter(ring => getSize(ring) > LeastWater * scale * scale),
		basins: toTile(collect(all.flatMap(tile => tile.basins))),
		ports: toTile(collect(all.flatMap(tile => tile.ports))),
		decks: toTile(decks),
		getNatural,
		scale
	});
}

const getSize = (ring: Point[]): number => Math.abs(ring.reduce((sum, [x, z], i) => {
	const [nextX, nextZ] = ring[(i + 1) % ring.length];

	return sum + x * nextZ - nextX * z;
}, 0)) / 2;
