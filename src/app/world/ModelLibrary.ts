import modelList from '~/resources/models.json';
import houseParts from '~/resources/houseParts.json';
import libraryTextures from '~/resources/libraryTextures.json';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const LibraryURL = 'https://models.jovenven.com/';
const LibraryGame = 'tiecuo';
// The clock also runs while the main thread is busy drawing: 4 s was too short for a slow device, which then used only bundled files
const LibraryTimeout = 20000;
/** The very first pictures hold up the start: they do not wait for the library longer than this */
const FirstFrameTimeout = 4000;
/** For what is asked for in the middle of the game: nothing waits for it, and a slow phone is busy drawing */
const PatientTimeout = 60000;

interface LibraryFile {
	path: string;
	local: string;
	/** The commit of the library to take it from, for a file younger than the one all models are pinned to */
	ref?: string;
}

interface LibraryModel extends LibraryFile {
	min: number[];
	max: number[];
	sockets?: Record<string, number[][]>;
}

const Models = modelList.models as Record<string, LibraryModel>;
const HouseParts = houseParts as unknown as Record<string, LibraryFile>;
const Images = modelList.images as Record<string, LibraryFile>;
const Textures = libraryTextures.files as Record<string, string>;

/**
 * Models come from meshmoor through R2, so they can be changed without deploying this app.
 * If R2 can't be reached, the copies bundled with the app are used.
 */
export default new class ModelLibrary {
	private files: Record<string, string> = {};
	private newest: Promise<Record<string, string>> = null;
	private readonly pinnedLists: Map<string, Promise<Record<string, string>>> = new Map();
	public ready: Promise<void> = Promise.resolve();
	private textureList: Promise<Record<string, string>> = null;

	public connect(): void {
		this.ready = this.fetchFileList().catch(e => {
			console.warn('Model library is not available, using bundled models', e);
		});
	}

	public getImageNames(): string[] {
		return Object.keys(Images);
	}

	public getImageURLs(name: string): string[] {
		return Images[name] ? this.getURLs(Images[name], this.files) : [];
	}

	/**
	 * Where to get a flat texture, best first. `local` is its bundled copy
	 * @param isFirst needed before the first frame: a slow library is not waited for
	 */
	public async getTextureURLs(local: string, isFirst: boolean = false): Promise<string[]> {
		const path = Textures[local];

		if (!path) {
			return [local];
		}

		if (isFirst) {
			const late = new Promise<boolean>(resolve => setTimeout(() => resolve(true), FirstFrameTimeout));

			if (await Promise.race([this.ready.then(() => false), late])) {
				return [local];
			}
		}

		await this.ready;

		// the commit the models are pinned to may be older than the textures; asked for once, even if it fails
		this.textureList ??= this.files[path] ? null : this.fetchPinnedList(libraryTextures.ref).catch((): Record<string, string> => ({}));

		const remote = this.files[path] ?? (await this.textureList)[path];

		return remote ? [`${LibraryURL}o/${remote}`, local] : [local];
	}

	public getBoundingBox(name: string): AABB3D {
		const {min, max} = Models[name];

		return new AABB3D(new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
	}

	public async loadModel(name: string): Promise<GLBGeometry> {
		return this.loadFile(Models[name], name);
	}

	/** The newest one in the library, not the one all models are pinned to: for models that are still being worked on */
	public async loadNewestModel(name: string): Promise<GLBGeometry> {
		this.newest ??= this.fetchJSON('v/main.json', PatientTimeout).then(json => json.files).catch(e => {
			console.warn('No newest list of the model library', e);

			return {};
		});

		return this.loadFile(Models[name], name, await this.newest);
	}

	/** Things to put around a model, by the name of their own model: x, y, z and turn in degrees */
	public getSockets(name: string): Record<string, number[][]> {
		return Models[name].sockets ?? {};
	}

	private async loadFile(file: LibraryFile, name: string, newest: Record<string, string> = {}): Promise<GLBGeometry> {
		await this.ready;

		const first = newest[file.path];
		const files = file.ref ? await this.fetchPinnedList(file.ref).catch((): Record<string, string> => ({})) : this.files;
		const urls = this.getURLs(file, files);

		for (const url of first ? [`${LibraryURL}o/${first}`, ...urls] : urls) {
			try {
				const response = await fetch(url);

				if (!response.ok) {
					throw new Error(`Status: ${response.status}`);
				}

				return parseGLB(await response.arrayBuffer());
			} catch (e) {
				console.error(`Failed to load ${url}`, e);
			}
		}

		throw new Error(`Failed to load model ${name}`);
	}

	/** A part of the townhouses: no size is known for these, they are only used to build whole houses */
	public async loadHousePart(name: string): Promise<GLBGeometry> {
		return this.loadFile(HouseParts[name], name);
	}

	/**
	 * A file that is only in the library, by its path there
	 * @param ref take it from this commit of the library instead of the one all models are pinned to
	 */
	public async loadRemote(path: string, ref?: string): Promise<ArrayBuffer> {
		await this.ready;

		const files = ref ? await this.fetchPinnedList(ref) : this.files;
		const file = files[path];

		if (!file) {
			throw new Error(`Not in the model library: ${path}`);
		}

		const response = await fetch(`${LibraryURL}o/${file}`);

		if (!response.ok) {
			throw new Error(`${path}: ${response.status}`);
		}

		return response.arrayBuffer();
	}

	/** Like `loadRemote`, but from the newest list of the library: for files younger than the commit the models are pinned to */
	public async loadNewest(path: string): Promise<ArrayBuffer> {
		const file = (await this.fetchJSON('v/main.json', PatientTimeout)).files[path];

		if (!file) {
			throw new Error(`Not in the model library: ${path}`);
		}

		const response = await fetch(`${LibraryURL}o/${file}`);

		if (!response.ok) {
			throw new Error(`${path}: ${response.status}`);
		}

		return response.arrayBuffer();
	}

	/** The list of one commit never changes: asked for once, however many files are taken from it */
	private fetchPinnedList(ref: string): Promise<Record<string, string>> {
		let list = this.pinnedLists.get(ref);

		if (!list) {
			list = this.fetchJSON(`r/${ref}.json`, PatientTimeout).then(json => json.files);
			list.catch(() => this.pinnedLists.delete(ref));
			this.pinnedLists.set(ref, list);
		}

		return list;
	}

	private getURLs(file: LibraryFile, files: Record<string, string>): string[] {
		const remote = files[file.path];

		return remote ? [`${LibraryURL}o/${remote}`, file.local] : [file.local];
	}

	private async fetchFileList(): Promise<void> {
		const {ref} = await this.fetchJSON(`v/${LibraryGame}/version.json`);

		if (!/^[0-9a-f]{40}$/.test(ref)) {
			throw new Error('Invalid model library version');
		}

		this.files = (await this.fetchJSON(`r/${ref}.json`)).files;
	}

	private async fetchJSON(path: string, timeout: number = LibraryTimeout): Promise<any> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeout);

		try {
			const response = await fetch(LibraryURL + path, {signal: controller.signal});

			if (!response.ok) {
				throw new Error(`${path}: ${response.status}`);
			}

			return await response.json();
		} finally {
			clearTimeout(timer);
		}
	}
};
