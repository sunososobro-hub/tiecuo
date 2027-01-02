import {addRoads, createRoadNet, findRoute, RouteRoad} from "../../../../partmoor/route/route.js";
import getMapmoor, {setMapmoor} from "../../mapmoor";
import {FacilityKinds} from "../mapGuide";
import {readRoads, roadTileAt, RoadTileSize} from "../roadTiles";
import {AllFuel, facilityOf, findGuideMistakes, Known, noteSeen, readKnown, roundMetres, whatIsKnown} from "./guide";
import {getSurvival} from "./survival";
import {getWords} from "./words";

const {outbreak: {guide}} = getSurvival();

test('only shops, filling stations, chemists, hospitals and the police are on the map, never a home and never a name', () => {
	expect(['convenience', 'supermarket'].map(shop => facilityOf({shop, name: '甲店'}))).toEqual(['convenience', 'supermarket']);
	expect(['fuel', 'pharmacy', 'hospital', 'police'].map(amenity => facilityOf({amenity}))).toEqual(['fuel', 'pharmacy', 'hospital', 'police']);
	expect([{}, {shop: 'yes'}, {shop: 'car_repair'}, {amenity: 'school'}, {building: 'house'}, {building: 'apartments', name: '某某社區'}].map(facilityOf))
		.toEqual([null, null, null, null, null, null]);

	// every kind has its word, and what is wrong with it too
	const words = getWords().guide;

	expect(Object.keys(words.kinds).sort()).toEqual([...FacilityKinds].sort());
	expect(Object.keys(words.seen).sort()).toEqual(['dry', 'empty', 'shut']);
});

test('nothing is known of a shop until it has been seen, and of the petrol until the phone has said so', () => {
	const known: Known = {};
	const shop = {id: '7', kind: 'convenience' as const};
	const station = {id: '9', kind: 'fuel' as const};

	expect([whatIsKnown(known, shop), whatIsKnown(known, station)]).toEqual([null, null]);
	expect(noteSeen(known, '7', 'empty')).toBe(true);
	expect(noteSeen(known, '7', 'empty')).toBe(false);
	expect(whatIsKnown(known, shop)).toBe('empty');
	expect(whatIsKnown(known, {...shop, id: '8'})).toBeNull();

	noteSeen(known, AllFuel, 'dry');
	expect([whatIsKnown(known, station), whatIsKnown(known, {...shop, id: '8'})]).toEqual(['dry', null]);

	// a kept game knows the same, and nothing it cannot read
	expect(readKnown({...known, 5: 'open', 6: 3})).toEqual(known);
	expect(readKnown('x')).toEqual({});
	expect(noteSeen(known, '7', null)).toBe(true);
	expect(whatIsKnown(known, shop)).toBeNull();
});

test('far is told in metres, and from a kilometre on in kilometres', () => {
	expect([3, 236, 994, 996, 2367].map(roundMetres)).toEqual([{metres: 0}, {metres: 240}, {metres: 990}, {kilometres: '1.0'}, {kilometres: '2.4'}]);
});

test('a mistake in the file is found', () => {
	expect(findGuideMistakes(guide)).toEqual([]);
	expect(findGuideMistakes(undefined).length).toBeGreaterThan(5);
	expect(findGuideMistakes({...guide, seenAt: 0})).toEqual(['outbreak.guide.seenAt：0 要在 10～200']);
	expect(findGuideMistakes({...guide, around: [800, 300]})).toEqual(['outbreak.guide.around[1]：300 要在 800～8000']);
	expect(findGuideMistakes({...guide, roads: {...guide.roads, track: 0}})).toEqual(['outbreak.guide.roads：每一種路一個數字，1～20']);
	expect(findGuideMistakes({...guide, road: 1})).toEqual(['outbreak.guide：不認得「road」']);
});

describe('the roads of a tile', () => {
	const [tileX, tileY] = [54885, 28041];
	const north = Math.PI * 6378137 - tileY * RoadTileSize;
	const west = tileX * RoadTileSize - Math.PI * 6378137;
	/** As the decoder hands them over: parts of the tile, east and south */
	const decoded = (roads: {tags: object; line: [number, number][]}[]): object => ({layers: new Map([['highways', {
		features: roads.map(({tags, line}) => ({type: 1, tags: {type: 'path', ...tags}, geometry: [line]}))
	}]])});
	const read = (roads: {tags: object; line: [number, number][]}[], x: number = tileX): RouteRoad[] => {
		const mapmoor = getMapmoor();

		setMapmoor({
			...mapmoor,
			readVectorTileLayers: (): object => ({layers: [{name: 'buildings'}, {name: 'highways'}]}),
			decodeVectorTileLayers: (tile: {layers: {name: string}[]}): object => {
				expect(tile.layers.map(({name}) => name)).toEqual(['highways']);

				return decoded(roads);
			}
		} as any);

		try {
			return readRoads(new ArrayBuffer(8), x, tileY, guide.roads);
		} finally {
			setMapmoor(mapmoor);
		}
	};

	it('has those for cars in map units, and no footpaths', () => {
		const roads = read([
			{tags: {pathType: 'residential', oneway: 'true'}, line: [[0.5, 0], [0.5, 1]]}, {tags: {pathType: 'footway'}, line: [[0, 0.5], [1, 0.5]]},
			{tags: {pathType: 'steps'}, line: [[0, 0.5], [1, 0.5]]}, {tags: {pathType: 'track'}, line: [[0.1, 0.1], [0.2, 0.1]]}
		]);

		expect(roads.map(({oneway, cost}) => [oneway, cost])).toEqual([[true, guide.roads.residential], [false, guide.roads.track]]);
		expect(roads[0].points[0][0]).toBeCloseTo(north, 3);
		expect(roads[0].points[0][1]).toBeCloseTo(west + RoadTileSize / 2, 3);
		expect(roads[0].points[1][0]).toBeCloseTo(north - RoadTileSize, 3);
		expect(roadTileAt(north - 10, west + 10)).toEqual([tileX, tileY]);
	});

	it('goes on in the tile beside it, though both reach over the edge', () => {
		const net = createRoadNet({scale: 1.1});
		const tags = {pathType: 'primary'};

		addRoads(net, 'a', read([{tags, line: [[0.2, 0.5], [1.08, 0.5]]}]));
		addRoads(net, 'b', read([{tags, line: [[-0.08, 0.50004], [0.3, 0.50004], [0.3, 0.9]]}], tileX + 1));

		const at = (x: number, y: number): {x: number; z: number} => ({x: north - y * RoadTileSize, z: west + x * RoadTileSize});

		expect(findRoute(net, at(0.2, 0.5), at(1.3, 0.9)).length).toBeCloseTo(1.5 * RoadTileSize / 1.1, -1);
	});
});
