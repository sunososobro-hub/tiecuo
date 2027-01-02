import * as THREE from 'three/webgpu';
import letGo from "~/app/three/letGo";
import Config from "~/app/Config";
import {allowAlike} from "~/app/three/drawAlike";
import {savesMemory} from "~/app/three/engineChoice";
import Places, {getPageSize} from "~/app/three/Places";
import {Nobody, VertexArrays} from "~/app/three/vertexPacking";
import {GroundPiece} from "~/app/three/grassLand";
import {DrawParts, joinRanges} from "~/app/three/drawParts";
import {setViews, Views} from "~/app/three/views";

/** A page has tiles of one square of so many meters: what is behind the camera is not drawn, and floats stay exact */
const BlockSize = 6 * Config.TileSize;
/** After what stands on the land, before the land itself (1) */
const CoverOrder = 0.5;
/** Meters to a tile from where on its roads are not worth a second drawing: the land under them is a few lines of pixels */
const CoverReach = 150;

export interface PageOptions {
	/** For whoever counts what is drawn */
	name: string;
	material: any;
	/** Draws the same corners once more in the picture, before the land, see `MapMaterials.createCover` */
	cover?: any;
	/** Attribute name to numbers for each vertex. `position` and `uv` are floats, all others bytes */
	layout: Record<string, number>;
	/** The attribute with the number of the ring of the ground, and which of its bytes it is. `Nobody`: not drawn. Houses stand by themselves */
	ring?: [name: string, offset: number];
	renderOrder?: number;
	castShadow?: boolean;
	/** Meters from the camera to where it is too small to be seen, whatever way it lies. Without it everything is drawn */
	reach?: number;
	/** It lies on the ground: from the street nothing is left of it in the distance, see `Ground.isFlat` */
	liesOnGround?: boolean;
	/** Which bit of the `views` of a tile belongs to this camera: the picture or a shadow map */
	getView: (camera: any) => Views;
}

/** A tile, for its lots. x, z are Mercator meters; the ring of the ground it lies on, -1 for none; the views that see it, a bit for each */
export interface Ground {
	x: number;
	z: number;
	ring: number;
	views: Views;
	/** Meters from the camera to its nearest side */
	distance: number;
	/** Seen so much from the side that what lies on it is no more than a line */
	isFlat: boolean;
	/** Meters. Lower houses are lost in the distance */
	leastHeight: number;
	/** All of it lies beyond the fine rings of the ground: its simple lots are drawn, near the camera those with all the cuts (#948) */
	isFar?: boolean;
}

/** A house in a lot, `start` counts from that of the lot */
export interface Piece {
	start: number;
	count: number;
	height: number;
}

interface Page {
	mesh: any;
	/** With `PageOptions.cover` */
	twin: any;
	/** What each view sees of it. Empty after a change */
	ranges: Map<Views, number[]>;
	/** What the twin draws of that, null after a change */
	covered: number[];
	/** By where they start */
	sorted: Lot[];
	places: Places;
	/** The vertices count from here, Mercator meters */
	origin: {x: number; z: number};
	lots: Set<Lot>;
}

/** Vertices of one tile in a page */
export interface Lot {
	page: Page;
	start: number;
	count: number;
	owner: Ground;
	/** Who saw it when the ranges of its page were made, and how high a house had to be */
	views: Views;
	leastHeight: number;
	pieces?: Piece[];
	/** Drawn only while its tile is far, or only while it is not. Without it always */
	isFar?: boolean;
	/** Its tile is drawn with the other one */
	isSwapped: boolean;
	/** Within `CoverReach` */
	isClose: boolean;
}

/** Small gaps between two lots are drawn with them, which does no harm but where a tile would be there twice, near and far */
function splitAtSwapped(lots: Lot[]): Lot[][] {
	const parts: Lot[][] = [[]];

	for (const lot of lots) {
		if (lot.isSwapped) {
			parts.push([]);
		} else {
			parts[parts.length - 1].push(lot);
		}
	}

	return parts.filter(part => part.length > 0);
}

/**
 * The same kind of thing of many tiles in a few big meshes, so that a map of two hundred tiles is drawn with a handful of calls:
 * for the processor every mesh costs the same, however little is in it.
 * Where a tile stands is in its vertices, and the mesh carries the origin of its page. Read from a table on the graphics
 * card instead, far tiles were drawn around the player on some cards: walls and kerbs across the streets (#363, #509, #561)
 */
export default class TilePages {
	private readonly pages: Page[] = [];
	private readonly pivot = {x: 0, z: 0};

	public constructor(private readonly scene: any, private readonly options: PageOptions) {
	}

	/** Positions are in the coordinates of the tile, and the byte of the ring is filled in here */
	public add(count: number, owner: Ground, arrays: VertexArrays, pieces?: Piece[], isFar?: boolean): Lot {
		const [x, z] = [owner.x, owner.z].map(v => Math.floor(v / BlockSize + 1e-6) * BlockSize);
		const near = this.pages.filter(({origin}) => origin.x === x && origin.z === z);
		let page = near.find(({places}) => places.size >= count && (places.end + count <= places.size));
		let start = page ? page.places.take(count) : -1;

		// Into a gap, if the ends are full
		for (let i = 0; start < 0 && i < near.length; i++) {
			page = near[i];
			start = page.places.take(count);
		}

		if (start < 0) {
			page = this.createPage(getPageSize(near.reduce((sum, {places}) => sum + places.size, 0), count, savesMemory), {x, z});
			start = page.places.take(count);
		}

		const lot: Lot = {page, start, count, owner, views: 0, leastHeight: 0, pieces, isFar, isSwapped: false, isClose: false};

		for (const [name, size] of Object.entries(this.options.layout)) {
			page.mesh.geometry.attributes[name].array.set(arrays[name], start * size);
			this.send(page, name, start, count);
		}

		const {array} = page.mesh.geometry.attributes.position;
		const [dx, dz] = this.getOffset(lot);

		for (let i = start * 3; i < (start + count) * 3; i += 3) {
			array[i] += dx;
			array[i + 2] += dz;
		}

		this.updateRing(lot);
		page.lots.add(lot);
		this.sortLots(page);

		return lot;
	}

	public remove(lot: Lot): void {
		const {page, start, count} = lot;

		// All in one point: nothing is left to see, whatever the shader makes of it
		page.mesh.geometry.attributes.position.array.fill(0, start * 3, (start + count) * 3);
		this.send(page, 'position', start, count);
		page.places.giveBack(start, count);
		page.lots.delete(lot);
		this.sortLots(page);

		if (page.lots.size === 0) {
			this.scene.remove(page.mesh);

			if (page.twin) {
				this.scene.remove(page.twin);
			}

			letGo(page.mesh);
			this.pages.splice(this.pages.indexOf(page), 1);
		}
	}

	/** After the ring of its tile has changed */
	public updateRing({page, start, count, owner}: Lot): void {
		if (!this.options.ring) {
			return;
		}

		const [name, offset] = this.options.ring;
		const {array, itemSize} = page.mesh.geometry.attributes[name];
		const ring = owner.ring < 0 ? Nobody : owner.ring;

		for (let i = start * itemSize + offset; i < (start + count) * itemSize; i += itemSize) {
			array[i] = ring;
		}

		this.send(page, name, start, count);
	}

	/** Changes some bytes of a lot. `first` counts from its start */
	public patch({page, start}: Lot, name: string, offset: number, first: number, count: number, value: number): void {
		const {array, itemSize} = page.mesh.geometry.attributes[name];

		for (let i = start + first; i < start + first + count; i++) {
			array[i * itemSize + offset] = value;
		}

		this.send(page, name, start + first, count);
	}

	/** What a tile has here, as it lies in the page: no copy */
	public getPiece(lot: Lot): GroundPiece {
		const {page: {mesh: {geometry: {attributes}}}, start, count} = lot;
		const get = <T extends Float32Array | Uint8Array>({array, itemSize}: {array: T; itemSize: number}): T =>
			array.subarray(start * itemSize, (start + count) * itemSize) as T;

		return {position: get(attributes.position), uv: get(attributes.uv), normalId: get(attributes.normalId), offset: this.getOffset(lot)};
	}

	/** Everything is drawn in meters from there */
	public setPivot(x: number, z: number): void {
		Object.assign(this.pivot, {x, z});
		this.pages.forEach(page => this.placePage(page));
	}

	/** Another material for the pages with land within reach of a place, Mercator meters, and their own for all others */
	public wear(material: any, x: number = NaN, z: number = NaN, reach: number = 0): void {
		for (const {mesh, origin} of this.pages) {
			const isNear = material && x + reach > origin.x && x - reach < origin.x + BlockSize && z + reach > origin.z && z - reach < origin.z + BlockSize;

			mesh.material = isNear ? material : this.options.material;
		}
	}

	/** By the `views` of the tiles: the picture is 1, the shadow maps 2, 4, 8 */
	public update(): void {
		const {reach = Infinity, liesOnGround = false} = this.options;

		for (const page of this.pages) {
			let views = 0;
			let isCovered = false;

			for (const lot of page.sorted) {
				const {ring, distance, isFlat, leastHeight} = lot.owner;
				const isSwapped = lot.isFar !== undefined && lot.isFar !== !!lot.owner.isFar;
				const seen = isSwapped || this.options.ring && ring < 0 || distance > reach || liesOnGround && isFlat ? 0 : lot.owner.views;

				if (lot.views !== seen || lot.isSwapped !== isSwapped || lot.pieces && lot.leastHeight !== leastHeight) {
					lot.views = seen;
					lot.leastHeight = leastHeight;
					lot.isSwapped = isSwapped;
					page.ranges.clear();
					page.covered = null;
				}

				if (lot.isClose !== distance < CoverReach) {
					lot.isClose = !lot.isClose;
					page.covered = null;
				}

				views |= seen;
				isCovered ||= lot.isClose && (seen & 1) > 0;
			}

			setViews(page.mesh, this.options.castShadow ? views : views & 1);

			if (page.twin) {
				setViews(page.twin, isCovered ? 1 : 0);
			}
		}
	}

	private sortLots(page: Page): void {
		page.sorted = [...page.lots].sort((a, b) => a.start - b.start);
		page.ranges.clear();
		page.covered = null;
	}

	/** Only the tiles this camera sees: a page is three and a half kilometers long, most of it lies behind the player */
	private chooseRanges(page: Page, camera: any): void {
		const view = this.options.getView(camera);
		let ranges = page.ranges.get(view);

		if (!ranges) {
			ranges = this.findRanges(page, ({views}) => (views & view) > 0);
			page.ranges.set(view, ranges);
		}

		this.setRanges(page, ranges);
	}

	private findRanges(page: Page, isSeen: (lot: Lot) => boolean): number[] {
		return splitAtSwapped(page.sorted).flatMap(lots => joinRanges(lots
			.filter(isSeen)
			.flatMap(lot => lot.pieces && lot.leastHeight > 0 ?
				lot.pieces.filter(({height}) => height >= lot.leastHeight).map(({start, count}) => ({start: lot.start + start, count})) :
				[lot])
		));
	}

	private setRanges({mesh: {geometry}}: Page, ranges: number[]): void {
		const parts: DrawParts = geometry.userData.parts ??= {};
		const start = ranges[0] ?? 0;

		parts.ranges = ranges;
		geometry.drawRange.start = start;
		geometry.drawRange.count = ranges.length > 0 ? ranges[ranges.length - 2] + ranges[ranges.length - 1] - start : 0;
	}

	/** From the origin of the page to the corner of the tile */
	private getOffset({page: {origin}, owner}: Lot): [x: number, z: number] {
		return [owner.x - origin.x, owner.z - origin.z];
	}

	private placePage({mesh, twin, origin}: Page): void {
		for (const one of twin ? [mesh, twin] : [mesh]) {
			one.position.set(origin.x - this.pivot.x, 0, origin.z - this.pivot.z);
			one.updateMatrix();
			one.updateMatrixWorld(true);
		}
	}

	private send({mesh}: Page, name: string, start: number, count: number): void {
		const attribute = mesh.geometry.attributes[name];

		attribute.addUpdateRange(start * attribute.itemSize, count * attribute.itemSize);
		attribute.needsUpdate = true;
	}

	private createPage(size: number, origin: Page['origin']): Page {
		const {name: meshName, material, cover, layout, renderOrder = 0, castShadow = false} = this.options;
		const geometry = new THREE.BufferGeometry();

		for (const [name, numbers] of Object.entries(layout)) {
			const isFloat = name === 'position' || name === 'uv';
			const array = isFloat ? new Float32Array(size * numbers) : new Uint8Array(size * numbers);

			geometry.setAttribute(name, new THREE.BufferAttribute(array, numbers, !isFloat));
		}

		const create = (own: any, order: number, choose: (camera: any) => void): any => {
			const mesh = new THREE.Mesh(geometry, own);

			allowAlike(mesh);
			mesh.frustumCulled = false;
			mesh.matrixAutoUpdate = false;
			mesh.renderOrder = order;
			mesh.onBeforeRender = (_renderer: any, _scene: any, camera: any): void => choose(camera);
			this.scene.add(mesh);

			return mesh;
		};
		const mesh = create(material, renderOrder, camera => this.chooseRanges(page, camera));
		const twin = cover ? create(cover, CoverOrder, () => this.setRanges(
			page, page.covered ??= this.findRanges(page, ({views, isClose}) => isClose && (views & 1) > 0)
		)) : null;
		const page: Page = {mesh, twin, places: new Places(size), origin, lots: new Set(), sorted: [], ranges: new Map(), covered: null};

		mesh.name = meshName;
		mesh.receiveShadow = true;
		mesh.castShadow = castShadow;

		if (twin) {
			twin.name = `${meshName} cover`;
		}

		this.pages.push(page);
		this.placePage(page);

		return page;
	}
}
