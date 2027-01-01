import * as THREE from 'three/webgpu';
import {float, floor, If, int, max, min, mix, mod, renderGroup, smoothstep, texture, uniform, vec2} from 'three/tsl';
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import type TerrainSystem from "~/app/systems/TerrainSystem";
import {getHighGround, getSnowRules} from "~/lib/game/highGround";

const WorldSize = 40075016.68;
/** Heights along a side of a tile of snow, and what its picture has of the tiles around it */
const Size = 256;
const Border = 1;
const Side = Size + Border * 2;
/** Tiles along a side of the square around the camera, near and far */
const Window = 4;
const SlotsOfLevel = Window * Window;
const LookEvery = 250;
/** mapmoor's snow begins at most this far below its line: deep gullies on the shaded side */
const MostBelow = 500;

/**
 * The same snow twice: from the heights the ground near by is drawn with, 38 m apart and 39 km across, and from those of
 * the land beyond, 153 m apart and 157 km across. `shift`: where its first height lies in a tile, from the north-west corner, in heights
 */
const Levels = [
	{zoom: 12, shift: [1, 0]},
	{zoom: 10, shift: [0.625, 0.375]}
].map(({zoom, shift}) => ({zoom, shift, cell: WorldSize / 2 ** zoom / Size, half: 2 ** (zoom - 1) * Size}));

/** Trees keep the snow off the ground: less than that and a wood stays green, with that much it gives way */
const [WoodFrom, WoodTo] = [0.5, 0.95];

interface Slot {
	tile: string;
	/** What it was made of: the heights that were there and the rules */
	madeOf: string;
	/** Nothing but zeros */
	isEmpty: boolean;
}

/**
 * How much snow lies where (#1292), for the shaders and for what would grow there. mapmoor works it out from the shape of the
 * land, one tile of heights at a time; where the land is too low, or in summer, there is no picture and nothing to do
 */
export default class SnowCover {
	/** One layer for each tile. Nothing but one black pixel where there is no snow anywhere near */
	private readonly blank: any = createPicture(new Uint8Array(1), 1, 1);
	private readonly picture: any = texture(this.blank);
	private data: Uint8Array = null;
	private readonly slots: Slot[] = Levels.flatMap(() => Array.from({length: SlotsOfLevel}, () => ({tile: '', madeOf: '', isEmpty: true})));
	/** First tile of each window, to the east and to the south */
	private readonly starts: [number, number][] = Levels.map(() => [NaN, NaN]);
	/** North and west edge of each window from the pivot, and the slot of its first tile */
	private readonly windows = Levels.map(() => uniform(new THREE.Vector4()).setGroup(renderGroup));
	/** Stretched meters. Below it there is none, and a pixel there costs one comparison */
	private readonly least = uniform(1e9).setGroup(renderGroup);
	private readonly highest: WeakMap<ArrayLike<number>, number[]> = new WeakMap();
	private month: number = 0;
	private lastLook: number = -Infinity;

	public constructor(private readonly terrainSystem: TerrainSystem, private readonly work: PartmoorBudget) {
	}

	/** @returns whether what grows there has to look again: another month */
	public update(camera: {x: number; z: number}, pivot: {x: number; y: number}, month: number, now: number): boolean {
		const isFirst = this.month === 0;
		const isOtherMonth = month !== this.month;
		const isMoved = this.move(camera);

		if (isOtherMonth || isMoved || now - this.lastLook > LookEvery) {
			this.lastLook = now;
			this.month = month;
			this.look();
		}

		for (const [level, {cell, half, shift}] of Levels.entries()) {
			const [east, south] = this.starts[level];

			this.windows[level].value.set(
				(half - south * Size - shift[0]) * cell - pivot.x, (east * Size + shift[1] - half) * cell - pivot.y,
				MathUtils.mod(east, Window), MathUtils.mod(south, Window)
			);
		}

		const rules = this.data && getSnowRules(getHighGround(camera.x), month);

		this.least.value = rules ? (rules.line - MostBelow) * getStretch(camera.x) : 1e9;

		return isOtherMonth && !isFirst;
	}

	/** 0 to 1, as the shader has it near the camera. Mercator meters */
	public getAmount(x: number, z: number): number {
		const slot = this.data && this.findSlot(x, z);

		if (!slot || this.slots[slot.index].tile !== slot.tile || this.slots[slot.index].isEmpty) {
			return 0;
		}

		const [row, column] = [slot.row + Border, slot.column + Border];
		const [r, c] = [Math.floor(row), Math.floor(column)];
		const [u, v] = [row - r, column - c];
		const at = (i: number, j: number): number => this.data[slot.index * Side * Side + (r + i) * Side + c + j];

		return ((at(0, 0) * (1 - v) + at(0, 1) * v) * (1 - u) + (at(1, 0) * (1 - v) + at(1, 1) * v) * u) / 255;
	}

	/** Nothing may grow there: what is left of a wood has gone with its trees */
	public isSnowy(x: number, z: number, isWood: boolean = false): boolean {
		const amount = this.getAmount(x, z);

		return (isWood ? getShareInWood(amount) : amount) > 0.4;
	}

	/** Whether it is known by now how much lies there. Mercator meters */
	public isKnown(x: number, z: number): boolean {
		const slot = this.findSlot(x, z);

		return !slot || (this.slots[slot.index].tile === slot.tile && this.slots[slot.index].madeOf !== '');
	}

	/** TSL, inside `Fn`. place: from the pivot, height: stretched meters, as the ground is drawn, wood: 0 to 1 */
	public getAmountNode(place: any, height: any, wood: any = float(0)): any {
		const amount = float(0).toVar();

		If(height.greaterThan(this.least), () => {
			const [near, far] = this.windows.map((window, level) => {
				// columns to the east, rows to the south
				const at = vec2(place.y.sub(window.y), window.x.sub(place.x)).div(Levels[level].cell * Size).toVar();
				// 0 at the edge of the window and beyond it, 1 a bit inside
				const edge = min(min(at.x, at.y), min(at.x.oneMinus(), at.y.oneMinus()).add(Window - 1)).toVar();

				return {at, inside: smoothstep(0.02, 0.25, edge), read: (): any => {
					const tile = floor(at).clamp(0, Window - 1).toVar();
					const slot = mod(tile.add(window.zw), Window);
					const layer = int(slot.x.add(slot.y.mul(Window)).add(level * SlotsOfLevel).add(0.5));

					return this.picture.sample(at.sub(tile).mul(Size).add(Border + 0.5).div(Side)).depth(layer).level(0).x;
				}};
			});
			const share = near.inside.toVar();

			If(share.lessThan(1), () => {
				amount.assign(far.read().mul(far.inside));
			});
			If(share.greaterThan(0), () => {
				amount.assign(mix(amount, near.read(), share));
			});
			amount.assign(mix(amount, smoothstep(WoodFrom, WoodTo, amount), wood));
		});

		return amount;
	}

	private move({x, z}: {x: number; z: number}): boolean {
		let isMoved = false;

		for (const [level, {cell, half}] of Levels.entries()) {
			// as `TileAreaLoader` picks the tiles of heights
			const start: [number, number] = [
				Math.round((z / cell + half) / Size - Window / 2), Math.round((half - x / cell) / Size - Window / 2)
			];

			if (start.some((value, i) => value !== this.starts[level][i])) {
				this.starts[level] = start;
				isMoved = true;
			}
		}

		return isMoved;
	}

	private findSlot(x: number, z: number): {index: number; tile: string; row: number; column: number} | null {
		const {cell, half, shift} = Levels[0];
		const [row, column] = [half - x / cell - shift[0], z / cell + half - shift[1]];
		const [south, east] = [row, column].map(v => Math.floor(v / Size));
		const [firstEast, firstSouth] = this.starts[0];

		if (!(east >= firstEast && south >= firstSouth && east < firstEast + Window && south < firstSouth + Window)) {
			return null;
		}

		return {index: getSlot(0, east, south), tile: `${east},${south}`, row: row - south * Size, column: column - east * Size};
	}

	/** Which tiles are there now, and which of them have to be made again */
	private look(): void {
		for (const [level, {zoom}] of Levels.entries()) {
			const [firstEast, firstSouth] = this.starts[level];

			for (let i = 0; i < SlotsOfLevel; i++) {
				const [east, south] = [firstEast + i % Window, firstSouth + Math.floor(i / Window)];
				const index = getSlot(level, east, south);
				const slot = this.slots[index];
				const tile = `${east},${south}`;

				if (slot.tile !== tile) {
					// What lies there is of another place
					slot.tile = tile;
					slot.madeOf = '';
					this.write(index, null);
				}

				const rules = getSnowRules(getHighGround(getNorth(level, south)), this.month);
				const around = rules ? Around.map(([e, s]) => this.hasHeights(level, east + e, south + s) ? 1 : 0).join('') : '';
				const madeOf = rules ? `${JSON.stringify(rules)}${around}` : 'nothing';

				if (slot.madeOf === madeOf || (rules && !this.hasHeights(level, east, south))) {
					continue;
				}

				if (!rules || this.getHighest(level, east, south) < rules.line - MostBelow) {
					slot.madeOf = madeOf;
					this.write(index, null);
					continue;
				}

				this.work.add(() => {
					if (slot.tile !== tile || !this.hasHeights(level, east, south)) {
						return;
					}

					slot.madeOf = madeOf;
					this.write(index, getMapmoor().createSnowMap({
						size: Size, border: Border, heightScale: 1, spacing: Levels[level].cell, scale: MathUtils.getMercatorScaleFactorForTile(east, south, zoom),
						getTile: (e, s) => this.getHeights(level, east + e, south + s)
					}, rules)?.amount ?? null);
				}, {order: level, key: `snow${index}`});
			}
		}
	}

	private write(index: number, amount: Uint8Array | null): void {
		const slot = this.slots[index];

		if (!amount && slot.isEmpty) {
			return;
		}

		if (!this.data) {
			this.data = new Uint8Array(Side * Side * this.slots.length);
			this.picture.value = createPicture(this.data, Side, this.slots.length);
		}

		slot.isEmpty = !amount;

		if (amount) {
			this.data.set(amount, index * Side * Side);
		} else {
			this.data.fill(0, index * Side * Side, (index + 1) * Side * Side);
		}

		if (this.slots.every(({isEmpty}) => isEmpty)) {
			// Down from the mountains, or spring has come
			this.picture.value.dispose();
			this.picture.value = this.blank;
			this.data = null;
			return;
		}

		this.picture.value.addLayerUpdate(index);
		this.picture.value.needsUpdate = true;
	}

	private getSource(level: number, east: number, south: number): Float32Array | null {
		const {terrainHeightProvider, areaLoaders} = this.terrainSystem;

		return (level === 0 ?
			terrainHeightProvider.heightLoader.getBitmap(east, south, Levels[0].zoom, 1)?.data :
			// four of the far tiles are one tile of heights
			areaLoaders.height1.getLoadedTile(east >> 1, south >> 1)?.data) ?? null;
	}

	private hasHeights(level: number, east: number, south: number): boolean {
		return this.getSource(level, east, south) !== null;
	}

	/** Meters above the sea, `Size` x `Size` */
	private getHeights(level: number, east: number, south: number): Float32Array | null {
		const source = this.getSource(level, east, south);

		if (!source || level === 0) {
			return source;
		}

		const quarter = new Float32Array(Size * Size);

		for (let row = 0; row < Size; row++) {
			const from = ((south & 1) * Size + row) * Size * 2 + (east & 1) * Size;

			quarter.set(source.subarray(from, from + Size), row * Size);
		}

		return quarter;
	}

	/** Looked for once in every tile, at every other height: most of Taiwan is far too low */
	private getHighest(level: number, east: number, south: number): number {
		const source = this.getSource(level, east, south);
		const part = level === 0 ? 0 : (south & 1) * 2 + (east & 1);

		if (!this.highest.has(source)) {
			this.highest.set(source, []);
		}

		const known = this.highest.get(source);

		if (known[part] === undefined) {
			const width = level === 0 ? Size : Size * 2;
			let most = -Infinity;

			for (let row = 0; row < Size; row += 2) {
				const from = ((part >> 1) * Size + row) * width + (part & 1) * Size;

				for (let i = from; i < from + Size; i += 2) {
					most = Math.max(most, source[i]);
				}
			}

			known[part] = most;
		}

		return known[part];
	}
}

const Around = [-1, 0, 1].flatMap(south => [-1, 0, 1].map(east => [east, south]));

function getShareInWood(amount: number): number {
	const share = MathUtils.clamp((amount - WoodFrom) / (WoodTo - WoodFrom), 0, 1);

	return share * share * (3 - 2 * share);
}

/** A tile keeps its layer while the window moves on */
const getSlot = (level: number, east: number, south: number): number =>
	level * SlotsOfLevel + MathUtils.mod(south, Window) * Window + MathUtils.mod(east, Window);

/** The middle of a tile, Mercator meters */
const getNorth = (level: number, south: number): number => (Levels[level].half - (south + 0.5) * Size) * Levels[level].cell;

/** Mercator stretches the heights of the ground with the latitude */
export const getStretch = (x: number): number => MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, 0).lat);

function createPicture(data: Uint8Array, side: number, layers: number): any {
	const picture = new THREE.DataArrayTexture(data, side, side, layers);

	picture.format = THREE.RedFormat;
	picture.minFilter = picture.magFilter = THREE.LinearFilter;
	picture.unpackAlignment = 1;
	picture.needsUpdate = true;

	return picture;
}
