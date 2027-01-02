import * as THREE from 'three/webgpu';
import Tile from "~/app/objects/Tile";
import Config from "~/app/Config";
import {savesMemory} from "~/app/three/engineChoice";
import {getNeedles, UnknownNeedles} from "~/app/three/forestKinds";
import {RoomLowest, RoomReach, RoomSize} from "~/lib/tile-processing/tile3d/forestRoom";

/** Pixels per tile side: 2.4 m each. The built-up land fades out over two of them, 5 m */
const Size = RoomSize;
/** Pixels beyond the tile, so that the seams between tiles do not show */
const Padding = 1;
/** More than there are tiles (TileSystem.ts): new ones come before the old ones are gone */
const Slots = savesMemory ? 64 : 192;
const Nowhere = 255;
/** How much is left one pixel away, straight and diagonally */
const [FadeStraight, FadeDiagonal] = [128, 180];
/** Triangles filled in one go. The time for one path grows with the square of what is in it: the 13,000 of a tile in
 * Taipei took half a second at once and 10 ms like this (#365) */
const TrianglesPerFill = 32;
/** The browser only notes what is to be drawn, and draws it all when the picture is read: 40 to 80 ms at once on a
 * slow processor. Reading one pixel every so many fills has it draw those, to the same picture (#285) */
const FillsPerStep = 16;

/** Where the land is built up (concrete, soil, gravel; red) and where the wood stands (`forestRoom.ts`; green): one layer per tile and a small map that finds the layer (red) and says how many of its trees have needles (green, `getNeedles`) */
export default class BuiltUpLand {
	public readonly texture: any;
	public readonly map: any;
	/** From the place in a tile, 0 to 1, to the texture: scale and offset */
	public readonly uvScale: number = (Size - Padding * 2) / Size;
	public readonly uvOffset: number = Padding / Size;
	private readonly slots: Tile[] = new Array(Slots).fill(null);
	private readonly slotOf: Map<Tile, number> = new Map();
	private readonly needles: WeakMap<Tile, number> = new WeakMap();
	/** Canvases nobody is drawing on: a tile takes one for itself, since others are drawn between its steps */
	private readonly spare: CanvasRenderingContext2D[] = [];

	public constructor() {
		this.texture = new THREE.DataArrayTexture(new Uint8Array(Size * Size * Slots * 2), Size, Size, Slots);
		this.texture.format = THREE.RGFormat;
		this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
		this.texture.needsUpdate = true;

		const side = Config.TerrainMaskResolution;
		this.map = new THREE.DataTexture(new Uint8Array(side * side * 2).fill(Nowhere), side, side, THREE.RGFormat);
		this.map.minFilter = this.map.magFilter = THREE.NearestFilter;
		this.map.unpackAlignment = 1;
		this.map.needsUpdate = true;
	}

	/** In steps of some milliseconds each */
	public *add(tile: Tile): Generator<void> {
		const context = this.spare.pop() ?? createContext();
		let pixels: Uint8ClampedArray;

		// also when the tile goes while it is being drawn: `work.drop` ends the steps
		try {
			pixels = yield* this.fill(context, tile.builtUpLand);
		} finally {
			this.spare.push(context);
		}

		yield;

		const slot = this.slots.indexOf(null);

		if (slot === -1) {
			return;
		}

		this.slots[slot] = tile;
		this.slotOf.set(tile, slot);
		this.needles.set(tile, getNeedles(tile.forestTypes));
		this.write(pixels, slot, tile.forestRoom);
	}

	public remove(tile: Tile): void {
		if (this.slotOf.has(tile)) {
			this.slots[this.slotOf.get(tile)] = null;
			this.slotOf.delete(tile);
		}
	}

	/** How built up a place is, 0 to 1, as the ground is drawn. From its tile's south-west corner, in tiles */
	public getUsage(tile: Tile, north: number, east: number): number {
		if (!this.slotOf.has(tile)) {
			return 0;
		}

		const data: Uint8Array = this.texture.image.data;
		const [row, column] = [north, east].map(v => Math.max(0, v * (Size - Padding * 2) + Padding - 0.5));
		const [r, c] = [row, column].map(v => Math.min(Size - 2, Math.floor(v)));
		const [u, v] = [row - r, column - c];
		const at = (i: number, j: number): number => data[(this.slotOf.get(tile) * Size * Size + i * Size + j) * 2];

		return ((at(r, c) * (1 - v) + at(r, c + 1) * v) * (1 - u) + (at(r + 1, c) * (1 - v) + at(r + 1, c + 1) * v) * u) / 255;
	}

	/** The room of the wood at a place, see forestRoom.ts; null where the tile is not there. For ?debug */
	public getRoom(tile: Tile, north: number, east: number): number | null {
		if (!this.slotOf.has(tile)) {
			return null;
		}

		const [row, column] = [north, east].map(v => Math.max(0, Math.min(Size - 1, Math.round(v * (Size - Padding * 2) + Padding - 0.5))));
		const green = this.texture.image.data[(this.slotOf.get(tile) * Size * Size + row * Size + column) * 2 + 1];

		return green / 255 * (RoomReach - RoomLowest) + RoomLowest;
	}

	/** @param originX first tile of the map, from `TerrainSystem.maskOrigin` */
	public updateMap(originX: number, originY: number): void {
		const side = Config.TerrainMaskResolution;
		// Nowhere and UnknownNeedles are the same number
		const data = new Uint8Array(side * side * 2).fill(Nowhere);

		for (const [tile, slot] of this.slotOf) {
			const x = tile.x - originX;
			const y = tile.y - originY;

			if (x >= 0 && x < side && y >= 0 && y < side) {
				data[(y * side + x) * 2] = slot;
				data[(y * side + x) * 2 + 1] = this.needles.get(tile) ?? UnknownNeedles;
			}
		}

		const old: Uint8Array = this.map.image.data;

		if (data.some((value, i) => value !== old[i])) {
			old.set(data);
			this.map.needsUpdate = true;
		}
	}

	/** @param vertices triangles of x (north) and z (east), 0 to 1 */
	private *fill(context: CanvasRenderingContext2D, vertices: Float32Array): Generator<void, Uint8ClampedArray> {
		const scale = Size - Padding * 2;

		context.setTransform(1, 0, 0, 1, 0, 0);
		context.fillStyle = '#000';
		context.fillRect(0, 0, Size, Size);
		context.setTransform(scale, 0, 0, scale, Padding, Padding);
		context.fillStyle = '#fff';
		context.beginPath();

		for (let i = 0; i < vertices.length; i += 6) {
			let [ax, az, bx, bz, cx, cz] = vertices.subarray(i, i + 6);

			// All the same way round, or triangles that overlap cancel out
			if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) < 0) {
				[bx, bz, cx, cz] = [cx, cz, bx, bz];
			}

			context.moveTo(az, ax);
			context.lineTo(bz, bx);
			context.lineTo(cz, cx);
			context.closePath();

			if ((i / 6 + 1) % TrianglesPerFill === 0) {
				context.fill();
				context.beginPath();

				if ((i / 6 + 1) % (TrianglesPerFill * FillsPerStep) === 0) {
					context.getImageData(0, 0, 1, 1);
					yield;
				}
			}
		}

		context.fill();

		return context.getImageData(0, 0, Size, Size).data;
	}

	/** Lets the edges fade out and sends the layer */
	private write(pixels: Uint8ClampedArray, slot: number, room: Uint8Array | null): void {
		const out: Uint8Array = this.texture.image.data;

		const first = slot * Size * Size * 2;

		for (let y = 0; y < Size; y++) {
			const row = y * Size;
			const above = y > 0 ? row - Size : row;
			const below = y < Size - 1 ? row + Size : row;

			for (let x = 0; x < Size; x++) {
				const left = x > 0 ? x - 1 : x;
				const right = x < Size - 1 ? x + 1 : x;
				let value = Math.min(255, pixels[(row + x) * 4] * 2);

				// nothing around it can be more
				if (value < 255) {
					const straight = Math.max(
						pixels[(above + x) * 4], pixels[(below + x) * 4], pixels[(row + left) * 4], pixels[(row + right) * 4]
					);
					const diagonal = Math.max(
						pixels[(above + left) * 4], pixels[(above + right) * 4], pixels[(below + left) * 4], pixels[(below + right) * 4]
					);

					// A pixel that is half covered counts as built up, or roads would lose a meter on each side
					value = Math.max(
						value,
						Math.min(255, straight * 2) - FadeStraight,
						Math.min(255, diagonal * 2) - FadeDiagonal
					);
				}

				out[first + (row + x) * 2] = value;
				out[first + (row + x) * 2 + 1] = room ? room[row + x] : 0;
			}
		}

		this.texture.addLayerUpdate(slot);
		this.texture.needsUpdate = true;
	}
}

function createContext(): CanvasRenderingContext2D {
	const canvas = document.createElement('canvas');

	canvas.width = canvas.height = Size;

	return canvas.getContext('2d', {willReadFrequently: true});
}
