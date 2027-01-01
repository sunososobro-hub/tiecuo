jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
import * as THREE from 'three/webgpu';
import getLayerTable from "./layerTable";
import {FringeFlag, getGroundKind, getGroundRuns, GroundKind} from "./projectedRuns";
import {createRingGeometry, fillRing, RingCells, RingCorners} from "./ringGrid";
import {getOldEngineUrl, isThreeEngine, isWebGLForced} from "./engineChoice";
import thinOut from "./thinOut";
import Places, {getPageSize} from "./Places";
import {GroundLayout, GroundRing, Nobody, packGround} from "./vertexPacking";
import TilePages, {Ground, Lot} from "./TilePages";
import {findTriangle} from "./groundSample";
import PictureQuality, {findSpared, getLevels, PhoneLevels, PictureLevels} from "./PictureQuality";
import SettingsContainer from "~/app/settings/SettingsContainer";
import Config from "~/app/Config";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

test('the new engine draws unless the address asks for the old one', () => {
	expect(isThreeEngine('')).toBe(true);
	expect(isThreeEngine('?fly')).toBe(true);
	expect(isThreeEngine('?fly&engine=old')).toBe(false);
	expect(isThreeEngine('?fly&engine=three')).toBe(true);
	expect(isWebGLForced('?engine=three&gpu=webgl')).toBe(true);
	expect(isWebGLForced('?engine=three')).toBe(false);
});

test('a picture that is named twice is stored once', () => {
	expect(getLayerTable(['a', 'n', 'm', 'b', 'n', 'm'], 3)).toEqual({
		layers: ['a', 'n', 'm', 'b'],
		table: [[0, 1, 2], [3, 1, 2]]
	});
});

test('what lies on the ground keeps its order', () => {
	const {Grass, AsphaltRoad, ConcreteRoad, Manhole, RoadPaint, Shore} = ProjectedTextures;
	const ids = [Shore, Grass, Grass, AsphaltRoad, ConcreteRoad, Manhole, RoadPaint].flatMap(id => [id, id, id]);

	expect(getGroundRuns(new Uint8Array(ids))).toEqual([
		{kind: GroundKind.Water, start: 0, count: 3},
		{kind: GroundKind.Surface, start: 3, count: 6},
		{kind: GroundKind.Road, start: 9, count: 6},
		{kind: GroundKind.Surface, start: 15, count: 3},
		{kind: GroundKind.Paint, start: 18, count: 3}
	]);
	expect(getGroundRuns(new Uint8Array())).toEqual([]);
	// the ragged edge of a car park is asphalt too, that of a lawn is not
	expect(getGroundKind(ProjectedTextures.Asphalt + FringeFlag)).toBe(GroundKind.Road);
	expect(getGroundKind(Grass + FringeFlag)).toBe(GroundKind.Surface);
});

test('all triangles of the ground look up', () => {
	const {position, index} = createRingGeometry(2);

	for (let i = 0; i < index.length; i += 3) {
		const [a, b, c] = [0, 1, 2].map(k => position.subarray(index[i + k] * 3, index[i + k] * 3 + 3));

		expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBe(1);
	}

	const hole = RingCells / 2 - 2;
	expect(index.length / 6).toBe(RingCells ** 2 * 2 - hole ** 2);
});

test('the edge of a ring takes the shape of the coarser ring', () => {
	const ring = new Float32Array(RingCorners ** 2 * 4);
	const coarse = new Float32Array(RingCorners ** 2 * 4);
	const height = (x: number, z: number): number => Math.sin(x * 0.7) * 5 + Math.cos(z * 1.3 + x) * 3;
	const at = (data: Float32Array, x: number, z: number, k: number): number => data[(z * RingCorners + x) * 4 + k];

	fillRing(ring, 0, -64, 36, 1, height);
	fillRing(coarse, 0, -32, 18, 2, (x, z) => height(x * 2, z * 2));

	for (let z = 0; z < RingCells; z++) {
		for (let x = 0; x < RingCells; x++) {
			// the coarse ring between its corners, on its own diagonals
			const [cx, cz] = [x >> 1, z >> 1];
			const [u, v] = [(x & 1) / 2, (z & 1) / 2];
			const corner = (dx: number, dz: number): number => at(coarse, cx + dx, cz + dz, 0);
			const middle = (cx + cz) % 2 === 0 ? (corner(0, 0) + corner(1, 1)) / 2 : (corner(1, 0) + corner(0, 1)) / 2;
			const expected = u && v ? middle : corner(0, 0) + (corner(1, 0) - corner(0, 0)) * u + (corner(0, 1) - corner(0, 0)) * v;

			expect(at(ring, x, z, 1)).toBeCloseTo(expected, 4);
		}
	}
});

test('what is too small to see is left out, the rest comes in bands from near to far', () => {
	const near = [0, 0, 100, 1, 0];
	const far = [0, 0, 900, 1, 0];
	const farAndBig = [0, 0, 900, 5, 0];
	const eye = {x: 0, y: 0, z: 0};
	const all = new Float32Array([...far, ...farAndBig, ...near]);
	const {instances, counts} = thinOut(all, 5, 0.5, eye, 0.0015, [50, 200]);

	expect(Array.from(instances)).toEqual([...near, ...farAndBig]);
	expect(counts).toEqual([0, 1]);
	expect(thinOut(all, 5, 0.5, eye, 0, []).instances).toEqual(all);
});

it('falls back to the old engine at the same place', () => {
	const url = getOldEngineUrl('https://tiecuo.pages.dev/?fly&engine=three#24.9,121.1,25,0,250');

	expect(isThreeEngine(new URL(url).search)).toBe(false);
	expect(new URL(url).searchParams.has('fly')).toBe(true);
	expect(new URL(url).hash).toBe('#24.9,121.1,25,0,250');
});

describe('picture quality', () => {
	const run = (setting: string): {seen: number[]; frames: (seconds: number, fps: number, isBusy?: boolean) => void; settings: SettingsContainer} => {
		const settings = new SettingsContainer({quality: {statusValue: setting}});
		const quality = new PictureQuality(settings, localStorage);
		const seen: number[] = [];
		let now = 0;

		quality.onChange((_, index) => seen.push(index));

		return {seen, settings, frames: (seconds, fps, isBusy = false): void => {
			for (let i = 0; i < seconds * fps; i++) {
				quality.tick(now += 1000 / fps, isBusy);
			}
		}};
	};

	beforeAll(() => {
		(global as any).localStorage = {getItem: (): string => null, setItem: (): void => undefined, removeItem: (): void => undefined};
	});

	afterAll(() => {
		delete (global as any).localStorage;
	});

	test.each([['computer', PictureLevels], ['phone', PhoneLevels]])('every level of a %s draws less than the one before, and has a name in the settings', (_, levels) => {
		const {status, statusLabels} = Config.SettingsSchema.quality;

		expect(statusLabels.slice(1)).toEqual(levels.map(({name}) => name));
		expect(status.slice(1)).toEqual(levels.map((_, i) => String(i)));

		levels.slice(1).forEach((level, i) => {
			const better = levels[i];

			expect(level.pixels).toBeLessThan(better.pixels);
			expect(level.shadowReach).toBeLessThan(better.shadowReach);
			expect(level.houseReach).toBeLessThan(better.houseReach);
			expect(level.smallestThing).toBeGreaterThan(better.smallestThing);
			expect(level.nearReach).toBeLessThan(better.nearReach);
			expect(level.furnitureReach).toBeLessThan(better.furnitureReach);
			expect(level.mapReach).toBeLessThanOrEqual(better.mapReach);
			expect(level.coarse).toBeGreaterThanOrEqual(better.coarse);
		});
	});

	test('a phone draws less at its best than a computer, and as before at the two lightest (#598)', () => {
		expect(getLevels('computer')).toBe(PictureLevels);
		expect(getLevels('weak')).toBe(PhoneLevels);
		expect(getLevels('medium')).toBe(PhoneLevels);
		expect(PhoneLevels.slice(2)).toEqual(PictureLevels.slice(2));

		PhoneLevels.slice(0, 2).forEach((level, i) => {
			expect(level.pixels).toBeLessThan(PictureLevels[i].pixels);
			expect(level.shadowReach).toBeLessThan(PictureLevels[i].shadowReach);
			expect(level.smallestThing).toBeGreaterThan(PictureLevels[i].smallestThing);
			// never two shadow maps in one frame, but for the nearest
			expect(Number.isInteger(level.shadowEvery)).toBe(true);
		});
	});

	test('a slow card gets less to draw, and more again when it can', () => {
		const {seen, frames} = run('auto');

		frames(10, 60);
		frames(5, 25);
		expect(seen).toEqual([0, 1]);
		frames(40, 60);
		expect(seen).toEqual([0, 1, 0]);
	});

	test('only the slow one of the two is spared, and both when nobody can tell', () => {
		expect(findSpared({code: 40, card: 10})).toBe('card');
		expect(findSpared({code: 8, card: 30})).toBe('code');
		expect(findSpared({code: 31, card: 24})).toBe(null);
		// both too slow for thirty frames
		expect(findSpared({code: 70, card: 30})).toBe(null);
		expect(findSpared({code: 40, card: null})).toBe(null);
		expect(findSpared({code: 0, card: 0})).toBe(null);

		const drop = (code: number, card: number | null): typeof PictureLevels[0] => {
			const quality = new PictureQuality(new SettingsContainer({quality: {statusValue: 'auto'}}), localStorage, () => ({code, card}));

			for (let i = 0, now = 0; i < 11 * 25; i++) {
				quality.tick(now += 40, false);
			}

			return quality.level;
		};

		expect(drop(35, null)).toEqual(PictureLevels[1]);
		expect(drop(35, 5)).toEqual({
			...PictureLevels[1], pixels: PictureLevels[0].pixels, grass: PictureLevels[0].grass, shadowDivider: PictureLevels[0].shadowDivider,
			coarse: PictureLevels[0].coarse
		});
		// a slow card gets fewer triangles too, not only fewer pixels (#843)
		expect(drop(5, 35)).toEqual({...PictureLevels[1], people: PictureLevels[0].people});
	});

	test('a map that is still being built does not count as a slow card', () => {
		const {seen, frames} = run('auto');

		frames(25, 15, true);
		expect(seen).toEqual([0]);
		frames(20, 60);
		expect(seen).toEqual([0]);
	});

	describe('with thirty frames as the limit (#843)', () => {
		const run = (saved: number): {quality: PictureQuality; play: (seconds: number, gap: number, code: number, card: number | null, beat?: number) => string} => {
			const load = {code: 0, card: null as number | null};
			const storage = {getItem: (): string => JSON.stringify({level: saved, at: Date.now(), version: ''}), setItem: (): void => undefined, removeItem: (): void => undefined};
			const quality = new PictureQuality(new SettingsContainer({quality: {statusValue: 'auto'}}), storage as unknown as Storage, () => load);
			let now = 0;

			return {quality, play: (seconds, gap, code, card, beat?): string => {
				Object.assign(load, {code, card});

				for (let i = 0; i < seconds * 1000 / gap; i++) {
					quality.tick(now += gap, false, {gap, beat});
				}

				return quality.level.name;
			}};
		};

		test('thirty steady frames are not slow, whatever the clocks say', () => {
			expect(run(1).play(300, 1000 / 30, 18, 30)).toBe('高');
			expect(run(1).play(50, 1000 / 30, 18, 22)).toBe('高');
		});

		test('less than thirty is', () => {
			expect(run(1).play(12, 50, 18, 45)).toBe('中');
			expect(run(1).play(12, 50, 18, null)).toBe('中');
		});

		test('there is a way back up, with as much time to spare as before', () => {
			expect(run(3).play(30, 1000 / 30, 8, 10)).toBe('中');
			expect(run(3).play(30, 1000 / 30, 8, null)).toBe('中');
			expect(run(3).play(300, 1000 / 30, 18, 22)).toBe('低');
		});

		describe('or sixty (#1006)', () => {
			const [sixty, ninety] = [1000 / 60, 1000 / 45];

			test('steady they are not slow, whatever the clocks say', () => {
				expect(run(1).play(300, sixty, 11.5, 13.1, sixty)).toBe('高');
				expect(run(1).play(300, sixty, 11.5, 16, sixty)).toBe('高');
				expect(run(1).play(300, ninety, 11.5, 13.1, ninety)).toBe('高');
			});

			test('less is', () => {
				expect(run(1).play(12, 25, 11.5, 22, sixty)).toBe('中');
				expect(run(1).play(12, 1000 / 30, 11.5, null, sixty)).toBe('中');
			});

			test('up it goes with half the time to spare', () => {
				expect(run(3).play(30, sixty, 5, 7, sixty)).toBe('中');
				// this is easy with thirty, not with sixty
				expect(run(3).play(300, sixty, 8, 10, sixty)).toBe('低');
			});
		});
	});

	test('what the player has chosen stays', () => {
		const {seen, frames, settings} = run('2');

		frames(60, 10);
		expect(seen).toEqual([2]);
		settings.update('quality', {statusValue: 'auto'});
		frames(40, 60);
		expect(seen).toEqual([2, 1]);
	});
});

describe('places in a page', () => {
	test('are given out from the start, and gaps are filled first', () => {
		const places = new Places(100);

		expect([places.take(30), places.take(20), places.take(40)]).toEqual([0, 30, 50]);
		expect(places.take(20)).toBe(-1);
		places.giveBack(30, 20);
		expect(places.take(8)).toBe(30);
		expect(places.take(12)).toBe(38);
		expect(places.take(10)).toBe(90);
		expect(places.take(1)).toBe(-1);
	});

	test('neighbours that are free become one, and what is free at the end was never used', () => {
		const places = new Places(100);

		[10, 10, 10, 10].forEach(count => places.take(count));
		places.giveBack(10, 10);
		places.giveBack(20, 10);
		expect(places.take(20)).toBe(10);
		places.giveBack(10, 20);
		places.giveBack(30, 10);
		expect(places.end).toBe(10);
		places.giveBack(0, 10);
		expect(places.end).toBe(0);
		expect(places.take(100)).toBe(0);
	});
});

test('what lies on the ground is not drawn before it has its ring, its normals can still be read', () => {
	const run = {kind: GroundKind.Surface, start: 3, count: 3};
	const {position, normalId} = packGround({
		positionBuffer: new Float32Array(18).map((_, i) => i),
		uvBuffer: new Float32Array(12),
		normalBuffer: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, -1, 0, 1, 0]),
		textureIdBuffer: new Uint8Array([1, 1, 1, 7, 7, 7])
	}, run);

	expect(Array.from(position)).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
	expect(Array.from(normalId)).toEqual([255, 255, 128, 7, 128, 255, 1, 7, 128, 255, 128, 7]);
});

test('only water gets its flow, and still water where nothing is known', () => {
	const data = {
		positionBuffer: new Float32Array(9), uvBuffer: new Float32Array(6), normalBuffer: new Float32Array(9),
		textureIdBuffer: new Uint8Array(3)
	};
	const flowBuffer = new Int8Array([127, -127, 0, 0, 1, 2, 3, 0, 0, 0, 0, 0]);
	const run = {start: 0, count: 3};

	expect(Array.from(packGround({...data, flowBuffer}, {...run, kind: GroundKind.Water}).flow))
		.toEqual([255, 1, 128, 128, 129, 130, 131, 128, 128, 128, 128, 128]);
	expect(Array.from(packGround(data, {...run, kind: GroundKind.Water}).flow)).toEqual(Array(12).fill(128));
	expect(packGround({...data, flowBuffer}, {...run, kind: GroundKind.Road}).flow).toBeUndefined();
});

describe('the pages of the ground', () => {
	const owner = (x: number, z: number): Ground => ({x: x * Config.TileSize, z: z * Config.TileSize, ring: -1, views: 1, distance: 0, isFlat: false, leastHeight: 0});
	const arrays = (x: number): any => ({
		position: new Float32Array([x, 1, 2, x + 9, 1, 2, x, 1, 9]), uv: new Float32Array(6), normalId: new Uint8Array(12)
	});
	const make = (): {pages: TilePages; scene: any} => {
		const scene = new THREE.Scene();

		return {scene, pages: new TilePages(scene, {name: 'ground', getView: () => 1, material: new THREE.MeshBasicMaterial(), layout: GroundLayout, ring: GroundRing})};
	};
	/** Where the first corner of a lot is drawn, from the pivot */
	const getPlace = ({page: {mesh}, start}: Lot): number[] => {
		const {array} = mesh.geometry.attributes.position;

		return [array[start * 3] + mesh.matrixWorld.elements[12], array[start * 3 + 2] + mesh.matrixWorld.elements[14]];
	};

	test('every tile is drawn where it stands, also after the pivot has moved', () => {
		const {pages} = make();
		const tiles = [owner(0, 0), owner(1, 5), owner(-1, -7), owner(40, 300)];
		const lots = tiles.map((tile, i) => pages.add(3, tile, arrays(i)));

		for (const [px, pz] of [[0, 0], [3 * Config.TileSize, -2 * Config.TileSize]]) {
			pages.setPivot(px, pz);
			lots.forEach((lot, i) => {
				const [x, z] = getPlace(lot);

				expect(x).toBeCloseTo(tiles[i].x + i - px, 1);
				expect(z).toBeCloseTo(tiles[i].z + 2 - pz, 1);
			});
		}
	});

	test('those that ask for the ground of a tile can take off where the page put it', () => {
		const {pages} = make();
		const {position, normalId, uv, offset} = pages.getPiece(pages.add(3, owner(2, 3), arrays(0)));

		expect(offset[0]).toBeCloseTo(2 * Config.TileSize, 3);
		expect(findTriangle([{position, normalId, uv, offset}], 1, 3)).toEqual({id: 0, height: 1});
		expect(findTriangle([{position, normalId, uv}], 1, 3)).toBeNull();
	});

	test('a far tile is drawn with its simple lot alone, a near one with all the cuts, and never with both (#948)', () => {
		const {pages} = make();
		const tiles = [owner(0, 0), owner(1, 0), owner(2, 0)];
		const lots = tiles.map(tile => [false, true].map(isFar => pages.add(3, tile, arrays(0), undefined, isFar)));
		const always = pages.add(3, tiles[2], arrays(0));
		const getDrawn = (): Lot[] => {
			const {mesh} = always.page;

			pages.update();
			mesh.onBeforeRender(null, null, null);

			const {ranges} = mesh.geometry.userData.parts;

			return [...lots.flat(), always].filter(({start}) =>
				ranges.some((_: number, i: number) => i % 2 === 0 && start >= ranges[i] && start < ranges[i] + ranges[i + 1]));
		};

		tiles.forEach(tile => tile.ring = 4);
		expect(getDrawn()).toEqual([lots[0][0], lots[1][0], lots[2][0], always]);
		tiles[1].isFar = tiles[2].isFar = true;
		expect(getDrawn()).toEqual([lots[0][0], lots[1][1], lots[2][1], always]);
		tiles[1].isFar = false;
		expect(getDrawn()).toEqual([lots[0][0], lots[1][0], lots[2][1], always]);
	});

	test('a tile that is gone leaves nothing behind, and an empty page goes too', () => {
		const {pages, scene} = make();
		const [first, second] = [owner(0, 0), owner(1, 0)].map(tile => pages.add(3, tile, arrays(5)));
		const {position, normalId} = pages.getPiece(first);

		first.owner.ring = 4;
		pages.updateRing(first);
		expect([normalId[1], normalId[5], normalId[9]]).toEqual([4, 4, 4]);
		expect(pages.getPiece(second).normalId[1]).toBe(Nobody);
		pages.update();
		expect(first.page.mesh.visible).toBe(true);
		pages.remove(first);
		expect(Array.from(position)).toEqual(Array(9).fill(0));
		pages.update();
		expect(second.page.mesh.visible).toBe(false);
		pages.remove(second);
		expect(scene.children.length).toBe(0);
	});
});

test('a phone leaves less room in the pages of the ground', () => {
	// a computer: as it always was
	expect([getPageSize(0, 300, false), getPageSize(65536, 300, false), getPageSize(131072, 300, false), getPageSize(0, 300000, false)]).toEqual([65536, 65536, 131072, 300000]);
	expect(getPageSize(1e6, 300, false)).toBe(262144);
	expect([getPageSize(0, 300, true), getPageSize(4096, 300, true), getPageSize(12288, 300, true)]).toEqual([4096, 4096, 12288]);
	expect(getPageSize(1e6, 300, true)).toBe(65536);
	expect(getPageSize(0, 90000, true)).toBe(90000);
});
