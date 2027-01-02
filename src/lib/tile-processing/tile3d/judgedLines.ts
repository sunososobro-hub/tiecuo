import type {VectorReader} from "~/lib/tile-processing/vector/providers/vectorReader";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {getGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import {DitchProfiles} from "~/lib/tile-processing/tile3d/trenches";
import getMapmoor from "~/lib/mapmoor";
import type {NeighbourRule, Rule, RuleChanges} from "../../../../mapmoor/neighbours";
import type {SettlementMap, SettlementOptions} from "../../../../mapmoor/settlement";

// What the lines and the bare ground of a tile really are, by what lies around them (mapmoor#43, mapmoor#78, mapmoor#171): a "stream" between
// houses or along a main road is a ditch, a "ditch" out in the fields one of earth, a "path" out in the land is bare earth, a "service" road on a mole is a part of its concrete. The rules are in mapmoor,
// `docs/neighbours.md`; here the tiles around are fetched, and it says which rules this game goes by

/** Of mapmoor's `getSurroundingRules`. Not `yard` and `woodside`: the ground by houses and woods has a look of its own here (docs/map-rules.md) */
const RuleNames = ['roadDrain', 'mappedDrain', 'channel', 'path', 'harbourRoad', 'harbour', 'harbourSide', 'mole', 'apron', 'quayScrap'];
/** Shingle between a road and the sea (#780). Apart from the others: it needs the heights */
const ShoreRuleName = 'shore';
/** Where this game wants other numbers than mapmoor has: `{wharf: {threshold: 0.6, evidence: {mole: {full: 30}}}}` */
const RuleNumbers: RuleChanges = {
	// No beach ends on a line: where its shingle gives way to grass wanders by so many meters (mapmoor#87)
	shore: {rough: 12}
};

type Surroundings = ReturnType<ReturnType<typeof getMapmoor>['getSurroundings']>;

/** What tiles say as neighbours: each is asked for by up to eight others */
const Known: Map<string, Promise<Surroundings | null>> = new Map();
const MaxKnown = 100;

let rules: {own: Rule[]; shore: Rule[]} = null;

/** Once: they are the same for every tile. The map code is not there yet when this file is read */
function getRules(): typeof rules {
	if (!rules) {
		const {getSurroundingRules, adjustRules} = getMapmoor();
		const all = adjustRules(getSurroundingRules(), RuleNumbers);

		rules = {own: all.filter(({name}) => RuleNames.includes(name)), shore: all.filter(({name}) => name === ShoreRuleName)};
	}

	return rules;
}

export interface JudgedTile {
	/** With their types, cut where these change */
	polylines: VectorPolyline[];
	/** Harbour land the map does not draw, for `layQuays` */
	quays: VectorArea[];
	/** For `layQuays` too: what it does with the wedges left between a quay and a road (mapmoor#152) */
	rules: Rule[];
	/** Town, village or neither, for what stands along the roads (mapmoor#162); null where the game does not ask */
	settlement: SettlementMap | null;
	/** @param map as it is drawn: nothing is laid on what it has. isShore: of a place in units of the tile */
	getShingle(map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>, isShore: (x: number, z: number) => boolean): VectorArea[];
}

/**
 * To be called before anything changes the tile
 * @param toWorld moves the nodes of a tile as it comes to where the tile being built has them
 * @param getHeights of the land itself, in the coordinates of that tile: in the hills a road along a stream makes no ditch of it (mapmoor#171)
 */
export default async function judgeTile(
	map: VectorFeatureCollection, provider: Pick<VectorReader, 'getFeaturesOfTypes'>,
	x: number, y: number, zoom: number, toWorld: (map: VectorFeatureCollection, x: number, y: number) => void,
	getHeights: (positions: Float64Array) => Promise<Float64Array> = async (positions): Promise<Float64Array> => new Float64Array(positions.length / 2).fill(NaN),
	settlements: SettlementOptions | null = null
): Promise<JudgedTile> {
	const {
		getSettlement, getSettlementTilesToAsk, getSurroundings, getTilesToAsk, getNeighbourTileTypes, measureLand, typeLines, typeGround
	} = getMapmoor();
	const {own: ownRules, shore} = getRules();
	const own = getSurroundings(map);

	const read = (tx: number, ty: number): Promise<Surroundings | null> => {
		const key = `${zoom}/${tx}/${ty}`;
		let surroundings = Known.get(key);

		if (!surroundings) {
			surroundings = provider.getFeaturesOfTypes(tx, ty, zoom, getNeighbourTileTypes()).then(tile => {
				toWorld(tile, tx, ty);

				return getSurroundings(tile);
			}).catch(() => {
				// Outside the map, or the server cannot be reached: taken for empty land
				Known.delete(key);

				return null;
			});
			Known.set(key, surroundings);

			if (Known.size > MaxKnown) {
				Known.delete(Known.keys().next().value);
			}
		}

		return surroundings;
	};

	const measured = measureLand(own, y, ownRules, getHeights);
	const forLines = getTilesToAsk(own, y, [...ownRules, ...shore]);
	const forSettlement = settlements ? getSettlementTilesToAsk(own, y, settlements) : [];
	const isSame = ([ax, ay]: [number, number], [bx, by]: [number, number]): boolean => ax === bx && ay === by;
	const all = await Promise.all([...forLines, ...forSettlement.filter(tile => !forLines.some(other => isSame(tile, other)))]
		.map(async ([dx, dy]) => ({dx, dy, surroundings: await read(x + dx, y + dy)})));
	const land = await measured;
	const known = all.filter(({surroundings}) => surroundings !== null);
	// The lines are judged by those they asked for: with more of them it would only take longer
	const around = known.filter(({dx, dy}) => forLines.some(tile => isSame(tile, [dx, dy])));

	return {
		rules: ownRules,
		settlement: settlements && getSettlement({own, around: known, tileY: y, ...settlements}),
		polylines: <VectorPolyline[]>typeLines(map, y, around, {own, rules: ownRules, choices: getGroundChoices(), land}),
		quays: <VectorArea[]>typeGround(map, y, around, {own, rules: ownRules}),
		getShingle: (drawn, isShore) => <VectorArea[]>typeGround(drawn, y, around, {own, rules: shore, isAllowed: (_, px, pz) => isShore(px, pz)})
	};
}

/** Water that runs in concrete, a small ditch or a channel (`DitchProfiles`): drawn by `createDitches` and not as water with a bank */
export const isDitch = ({descriptor}: VectorPolyline): boolean => (descriptor.judged?.type ?? '') in DitchProfiles;
/**
 * What may be a channel, by its tags alone: for the height of its water the tiles around are asked too, and those are not judged (mapmoor#214).
 * As wide as mapmoor's rule `channel` has it, in map units
 */
export function getChannelLines(polylines: VectorPolyline[], scale: number): {points: [number, number][]; halfWidth: number}[] {
	const {own} = getRules();
	const find = (name: string): NeighbourRule => <NeighbourRule>own.find(rule => rule.name === name);
	const [channel, drain] = [find('channel'), find('mappedDrain')];

	return polylines.filter(({descriptor: {type, waterwayType, width}, nodes}) => type === 'waterway' && nodes.length > 1 &&
		channel.judged.includes(waterwayType) && !(width > channel.maxWidth) && (width > drain.maxWidth || !drain.judged.includes(waterwayType))
	).map(({descriptor: {width, hasMappedWidth}, nodes}) => ({
		points: nodes.map(({x, y}): [number, number] => [x, y]), halfWidth: (hasMappedWidth ? width : channel.first.width) / 2 * scale
	}));
}

/** One with walls so far apart and so high that nobody climbs in and no car drives over (mapmoor#171) */
export const isChannel = ({descriptor}: VectorPolyline): boolean => descriptor.judged?.type === 'channel';
