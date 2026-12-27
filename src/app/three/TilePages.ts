import * as THREE from 'three/webgpu';
import Config from "~/app/Config";
import Places from "~/app/three/Places";
import {Nobody, VertexArrays} from "~/app/three/vertexPacking";
import {GroundPiece} from "~/app/three/grassLand";

/** Vertices of one page: 7 MB. A tile has up to a few hundred thousand on the ground */
const PageSize = 2 ** 18;
const FirstPageSize = 2 ** 16;
/** A page has tiles of one square of so many meters: what is behind the camera is not drawn, and floats stay exact */
const BlockSize = 6 * Config.TileSize;

export interface PageOptions {
	material: any;
	/** Attribute name to numbers for each vertex. `position` and `uv` are floats, all others bytes */
	layout: Record<string, number>;
	/** The attribute with the number of the ring of the ground, and which of its bytes it is. `Nobody`: not drawn */
	ring: [name: string, offset: number];
	renderOrder?: number;
	/** For things that throw shadows: the view (as in `views` of a tile) that belongs to the camera of a shadow map */
	getShadowView?: (camera: any) => number;
}

/** A tile, for its lots. x, z are Mercator meters; the ring of the ground it lies on, -1 for none; the views that see it, a bit for each */
export interface Ground {
	x: number;
	z: number;
	ring: number;
	views: number;
}

interface Page {
	mesh: any;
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
	public add(count: number, owner: Ground, arrays: VertexArrays): Lot {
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
			page = this.createPage(Math.max(count, near.length === 0 ? FirstPageSize : PageSize), {x, z});
			start = page.places.take(count);
		}

		const lot = {page, start, count, owner};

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
		page.mesh.geometry.setDrawRange(0, page.places.end);

		return lot;
	}

	public remove(lot: Lot): void {
		const {page, start, count} = lot;

		// All in one point: nothing is left to see, whatever the shader makes of it
		page.mesh.geometry.attributes.position.array.fill(0, start * 3, (start + count) * 3);
		this.send(page, 'position', start, count);
		page.places.giveBack(start, count);
		page.mesh.geometry.setDrawRange(0, page.places.end);
		page.lots.delete(lot);

		if (page.lots.size === 0) {
			this.scene.remove(page.mesh);
			page.mesh.geometry.dispose();
			this.pages.splice(this.pages.indexOf(page), 1);
		}
	}

	/** After the ring of its tile has changed */
	public updateRing({page, start, count, owner}: Lot): void {
		const [name, offset] = this.options.ring;
		const {array, itemSize} = page.mesh.geometry.attributes[name];
		const ring = owner.ring < 0 ? Nobody : owner.ring;

		for (let i = start * itemSize + offset; i < (start + count) * itemSize; i += itemSize) {
			array[i] = ring;
		}

		this.send(page, name, start, count);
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

	/** By the `views` of the tiles: the picture is 1, the shadow maps 2, 4, 8 */
	public update(): void {
		for (const {mesh, lots} of this.pages) {
			let views = 0;

			for (const {owner} of lots) {
				views |= owner.ring < 0 ? 0 : owner.views;
			}

			mesh.userData.views = views;
			mesh.visible = views > 0;
		}
	}

	/** From the origin of the page to the corner of the tile */
	private getOffset({page: {origin}, owner}: Lot): [x: number, z: number] {
		return [owner.x - origin.x, owner.z - origin.z];
	}

	private placePage({mesh, origin}: Page): void {
		mesh.position.set(origin.x - this.pivot.x, 0, origin.z - this.pivot.z);
		mesh.updateMatrix();
		mesh.updateMatrixWorld(true);
	}

	private send({mesh}: Page, name: string, start: number, count: number): void {
		const attribute = mesh.geometry.attributes[name];

		attribute.addUpdateRange(start * attribute.itemSize, count * attribute.itemSize);
		attribute.needsUpdate = true;
	}

	private createPage(size: number, origin: Page['origin']): Page {
		const {material, layout, renderOrder = 0, getShadowView} = this.options;
		const geometry = new THREE.BufferGeometry();

		for (const [name, numbers] of Object.entries(layout)) {
			const isFloat = name === 'position' || name === 'uv';
			const array = isFloat ? new Float32Array(size * numbers) : new Uint8Array(size * numbers);

			geometry.setAttribute(name, new THREE.BufferAttribute(array, numbers, !isFloat));
		}

		const mesh = new THREE.Mesh(geometry, material);

		mesh.frustumCulled = false;
		mesh.matrixAutoUpdate = false;
		mesh.receiveShadow = true;
		mesh.castShadow = Boolean(getShadowView);
		mesh.renderOrder = renderOrder;

		if (getShadowView) {
			let all = 0;

			mesh.onBeforeShadow = (_renderer: any, _object: any, _camera: any, shadowCamera: any): void => {
				all = geometry.drawRange.count;
				geometry.drawRange.count = mesh.userData.views & getShadowView(shadowCamera) ? all : 0;
			};
			mesh.onAfterShadow = (): void => {
				geometry.drawRange.count = all;
			};
		}

		this.scene.add(mesh);

		const page: Page = {mesh, places: new Places(size), origin, lots: new Set()};

		this.pages.push(page);
		this.placePage(page);

		return page;
	}
}
