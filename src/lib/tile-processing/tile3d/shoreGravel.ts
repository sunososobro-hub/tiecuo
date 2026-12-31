import type {Coast} from "../../../../mapmoor/earthworks";
import type {PolygonArea as Area, PolygonTools} from "../../../../mapmoor/roads";
import type {ShoreOnTile} from "../../../../mapmoor/shore";
import getMapmoor from "~/lib/mapmoor";
import VectorArea, {VectorAreaRing, VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

// Shingle on the land between a road and the sea where the map says nothing about it (#780, rule 4 of #1018). Land the map
// draws as anything stays as it is, and so does what lies farther from the water: soil and grass. Everything goes by what
// the map draws, never by where it is. 自己寫 近海礫石：地圖分類規則，搬遷單完成前程式留在 Tin

type Point = [number, number];
type Outline = ShoreOnTile['water'][number];

/** All in meters */
export interface ShoreGravelValues {
	/** So far from the water the shingle goes */
	width: number;
	/** Only so near to a road: it is the land between a road and the sea */
	roadReach: number;
	/** Land higher above the sea than this is a cliff or a hill, not a beach */
	highest: number;
	/** The sea and the heights are asked in squares of this side */
	cell: number;
}

export const ShoreGravelOfTaiwan: ShoreGravelValues = {width: 20, roadReach: 60, highest: 8, cell: 8};

const TileSize = 611.4962158203125;
/** 0 to 1: from this much of the sea on, the water beside a place is the sea (`Coast.getSea`) */
const LeastSea = 0.5;
/** Square meters */
const MinSize = 6;

const toRect = (tools: PolygonTools, x0: number, z0: number, x1: number, z1: number): Area =>
	tools.getArea([[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]);

/**
 * @param collection of the tile, after `layQuays`, in tile units. shores: of this tile and those around, moved to where they
 * lie. Returns the areas to add
 */
export default function layShoreGravel(
	{areas, polylines}: Pick<VectorFeatureCollection, 'areas' | 'polylines'>,
	shores: ShoreOnTile[],
	coast: Pick<Coast, 'getSea' | 'getHeight'>,
	scale: number,
	{width, roadReach, highest, cell}: ShoreGravelValues = ShoreGravelOfTaiwan
): VectorArea[] {
	const roads = polylines.filter(({descriptor, nodes}) =>
		descriptor.type === 'path' && descriptor.pathType === 'roadway' && nodes.length > 1);

	if (roads.length === 0) {
		return [];
	}

	const tools = getMapmoor().getPolygonTools();
	const {getArea, getPieces, getStrip, grow, intersect, subtract, unite} = tools;
	const side = TileSize / scale;
	const toPoints = (nodes: {x: number; y: number}[]): Point[] => nodes.map((n): Point => [n.x / scale, n.y / scale]);
	const tile = toRect(tools, 0, 0, side, side);
	// Cut far enough out that the edge of the cut grows nothing into the tile
	const edge = width + 1;
	const toWater = (outline: Outline): Area => unite(outline.flatMap(({points, isHole}) => {
		const area = getArea([points.map(([x, z]): Point => [x / scale, z / scale])]);

		return isHole ? area.map(path => [...path].reverse()) : area;
	}));
	const water = intersect(
		unite(...shores.flatMap(shore => shore.water.map(toWater))), toRect(tools, -edge, -edge, side + edge, side + edge));

	if (water.length === 0) {
		return [];
	}

	const strips = roads.map(({descriptor, nodes}) => ({line: toPoints(nodes), width: descriptor.width || 6}));
	let band = intersect(subtract(grow(water, width), water), tile);

	band = intersect(band, unite(...strips.map(({line}) => getStrip(line, roadReach * 2))));

	if (band.length === 0) {
		return [];
	}

	// What the map draws stays; ports too where their ground is left as it is
	const mapped = areas.map(({rings}) => {
		const get = (wanted: VectorAreaRingType): Area =>
			getArea(rings.filter(({type}) => type === wanted).map(({nodes}) => toPoints(nodes)));

		return subtract(get(VectorAreaRingType.Outer), get(VectorAreaRingType.Inner));
	});
	const ports = shores.flatMap(shore => shore.ports.map(toWater));
	const carriageways = strips.map(strip => getStrip(strip.line, strip.width));

	band = subtract(band, unite(...mapped, ...ports, ...carriageways));
	// Across a road from the water is not the shore: what does not reach the water any more goes
	const shore = grow(water, 0.5);
	const pieces = getPieces(band, MinSize)
		.map(({outer, holes}) => subtract(getArea([outer]), getArea(holes)))
		.filter(piece => intersect(piece, shore).length > 0);

	if (pieces.length === 0) {
		return [];
	}

	// The squares beside the sea and low enough, joined row by row
	const count = Math.ceil(side / cell);
	const squares: Area[] = [];

	for (let i = 0; i < count; i++) {
		let from: number = null;

		for (let j = 0; j <= count; j++) {
			const [x, z] = [(i + 0.5) * cell * scale, (j + 0.5) * cell * scale];
			const isBySea = j < count && coast.getSea(x, z) >= LeastSea && coast.getHeight(x, z) <= highest * scale;

			if (isBySea && from === null) {
				from = j;
			} else if (!isBySea && from !== null) {
				squares.push(toRect(tools, i * cell, from * cell, (i + 1) * cell, j * cell));
				from = null;
			}
		}
	}

	const toRing = (points: Point[], type: VectorAreaRingType): VectorAreaRing => ({
		type,
		nodes: [...points, points[0]].map(([x, z]) => (
			{type: 'node', osmReference: null, descriptor: null, x: x * scale, y: z * scale, rotation: 0}
		))
	});

	return getPieces(intersect(unite(...pieces), unite(...squares)), MinSize).map(({outer, holes}): VectorArea => ({
		type: 'area',
		osmReference: null,
		descriptor: {type: 'rock'},
		rings: [toRing(outer, VectorAreaRingType.Outer), ...holes.map(hole => toRing(hole, VectorAreaRingType.Inner))]
	}));
}
