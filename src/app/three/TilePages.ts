import * as THREE from 'three/webgpu';
import Places from "~/app/three/Places";
import {Nobody, VertexArrays} from "~/app/three/vertexPacking";

/** Vertices of one page: 7 MB. A tile has up to a few hundred thousand on the ground */
const PageSize = 2 ** 18;
const FirstPageSize = 2 ** 16;

export interface PageOptions {
	material: any;
	/** Attribute name to numbers for each vertex. `position` and `uv` are floats, all others bytes */
	layout: Record<string, number>;
	/** The attribute with the number of the tile, and which of its bytes it is */
	owner: [name: string, offset: number];
	renderOrder?: number;
	/** For things that throw shadows: the view (as in `update`) that belongs to the camera of a shadow map */
	getShadowView?: (camera: any) => number;
}

interface Page {
	mesh: any;
	places: Places;
	/** Which tiles have vertices here */
	owners: Map<number, number>;
}

/** Vertices of one tile in a page */
export interface Lot {
	page: Page;
	start: number;
	count: number;
	slot: number;
}

/**
 * The same kind of thing of many tiles in a few big meshes, so that a map of two hundred tiles is drawn with a handful of calls:
 * for the processor every mesh costs the same, however little is in it.
 * Where a tile stands and whether it is seen is in a table on the graphics card (`ViewUniforms.tiles`), so its vertices never change.
 */
export default class TilePages {
	private readonly pages: Page[] = [];

	public constructor(private readonly scene: any, private readonly options: PageOptions) {
	}

	/** @param slot number of the tile in the table */
	public add(count: number, slot: number, arrays: VertexArrays): Lot {
		let page = this.pages.find(({places}) => places.size >= count && (places.end + count <= places.size));
		let start = page ? page.places.take(count) : -1;

		// Into a gap, if the ends are full
		for (let i = 0; start < 0 && i < this.pages.length; i++) {
			page = this.pages[i];
			start = page.places.take(count);
		}

		if (start < 0) {
			page = this.createPage(Math.max(count, this.pages.length === 0 ? FirstPageSize : PageSize));
			start = page.places.take(count);
		}

		const lot = {page, start, count, slot};

		for (const [name, size] of Object.entries(this.options.layout)) {
			page.mesh.geometry.attributes[name].array.set(arrays[name], start * size);
			this.send(page, name, start, count);
		}

		page.owners.set(slot, (page.owners.get(slot) ?? 0) + 1);
		page.mesh.geometry.setDrawRange(0, page.places.end);

		return lot;
	}

	public remove({page, start, count, slot}: Lot): void {
		this.setOwner({page, start, count, slot}, 0, count, Nobody);
		page.places.giveBack(start, count);
		page.mesh.geometry.setDrawRange(0, page.places.end);

		if (page.owners.get(slot) === 1) {
			page.owners.delete(slot);
		} else {
			page.owners.set(slot, page.owners.get(slot) - 1);
		}

		if (page.owners.size === 0) {
			this.scene.remove(page.mesh);
			page.mesh.geometry.dispose();
			this.pages.splice(this.pages.indexOf(page), 1);
		}
	}

	/** Hides some vertices of a tile (`Nobody`), or gives them back to it */
	public setOwner({page, start}: Lot, first: number, count: number, slot: number): void {
		const [name, offset] = this.options.owner;
		const {array, itemSize} = page.mesh.geometry.attributes[name];

		for (let i = start + first; i < start + first + count; i++) {
			array[i * itemSize + offset] = slot;
		}

		this.send(page, name, start + first, count);
	}

	/** The numbers of a tile as they lie in the page */
	public getArray<T extends Float32Array | Uint8Array = Float32Array>({page, start, count}: Lot, name: string): T {
		const {array, itemSize} = page.mesh.geometry.attributes[name];

		return array.subarray(start * itemSize, (start + count) * itemSize);
	}

	/** @param seen for each tile the views it is in, a bit for each: the picture is 1, the shadow maps 2, 4, 8 */
	public update(seen: Uint8Array): void {
		for (const {mesh, owners} of this.pages) {
			let views = 0;

			for (const slot of owners.keys()) {
				views |= seen[slot];
			}

			mesh.userData.views = views;
			mesh.visible = views > 0;
		}
	}

	private send({mesh}: Page, name: string, start: number, count: number): void {
		const attribute = mesh.geometry.attributes[name];

		attribute.addUpdateRange(start * attribute.itemSize, count * attribute.itemSize);
		attribute.needsUpdate = true;
	}

	private createPage(size: number): Page {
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

		const page = {mesh, places: new Places(size), owners: new Map()};

		this.pages.push(page);

		return page;
	}
}
