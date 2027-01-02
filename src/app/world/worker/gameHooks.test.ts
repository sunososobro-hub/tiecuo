import Config from "~/app/Config";
import {Tower} from "~/app/world/landmarks/taipei101";
import {RoadRank} from "~/lib/game/cars";
import {unpackRoads} from "~/lib/game/traffic";
import MathUtils from "~/lib/math/MathUtils";
import type {TileRoad} from "~/lib/tile-processing/tile3d/hooks";
import {TerrainCells, TileSize} from "~/lib/tile-processing/tile3d/tileGrid";
import {getSurvival} from "~/lib/game/story/survival";
import {getGameParams} from "./gameHooks";

test('the game draws the land on the grid the map is cut for', () => {
	expect(Config.TileSize).toBe(TileSize);
	// the rings of the terrain: twice as fine where the camera is
	expect(Math.round(Config.TileSize / Config.TerrainRingSize * Config.TerrainRingSegmentCount) * 2).toBe(TerrainCells);
});

describe('what the game hangs on the map', () => {
	const {packRoads, flagBuilding, isTaken} = getGameParams(false).hooks;

	test('cars get their roads with the rank, not the driveways', () => {
		const road = (roadClass: string, oneway: boolean): TileRoad => ({roadClass, oneway, half: 3, points: [[0, 0], [10, 20]]});

		expect(unpackRoads(packRoads([road('service', false), road('primary', true), road('residential', false)]))).toEqual([
			{points: [[0, 0], [10, 20]], half: 3, oneway: true, rank: RoadRank.Main},
			{points: [[0, 0], [10, 20]], half: 3, oneway: false, rank: RoadRank.Lane}
		]);
	});

	test('nobody lives in a school; what the map says nothing about may be a home', () => {
		expect(flagBuilding('school')).toBe(true);
		expect(flagBuilding(undefined)).toBe(false);
	});

	test('the house of the survival story is built only for that story, in its own tile (#1148)', () => {
		const {home} = getSurvival().outbreak;
		const {x, y} = MathUtils.degrees2tile(home.lat, home.lon, 16);
		const [tileX, tileY] = [Math.floor(x), Math.floor(y)];
		const {getLots} = getGameParams(true, false, null, false, home).hooks;

		expect(getLots(tileX, tileY)).toHaveLength(1);
		expect(getLots(tileX - 1, tileY)).toEqual([]);
		expect(getGameParams(true).hooks.getLots).toBeUndefined();

		// its yard is bare, and only there (W7)
		const {isBare} = getGameParams(true, false, null, false, home).hooks;
		const at = MathUtils.degrees2meters(home.lat, home.lon);
		expect([isBare(at.x, at.y), isBare(at.x + 200, at.y)]).toEqual([true, false]);
		expect(getGameParams(true).hooks.isBare).toBeUndefined();
	});

	test('landmarks take their site only with a key, and only where they are drawn', () => {
		const {x, y} = MathUtils.degrees2meters(Tower.lat, Tower.lon);

		expect(isTaken).toBeNull();
		expect(getGameParams(true).hooks.isTaken).toBeNull();

		(globalThis as {LANDMARK_KEY?: string}).LANDMARK_KEY = 'key';

		try {
			expect(getGameParams(false).hooks.isTaken).toBeNull();
			expect(getGameParams(true).hooks.isTaken(x, y)).toBe(true);
			expect(getGameParams(true).hooks.isTaken(x + 1000, y)).toBe(false);
		} finally {
			delete (globalThis as {LANDMARK_KEY?: string}).LANDMARK_KEY;
		}
	});
});
