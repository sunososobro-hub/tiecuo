import modelList from '~/resources/models.json';
import houseParts from '~/resources/houseParts.json';
import libraryTextures from '~/resources/libraryTextures.json';
import libraryFiles from '~/resources/libraryFiles.json';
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
}

interface LibraryModel extends LibraryFile {
	min: number[];
	max: number[];
}

const Models = modelList.models as Record<string, LibraryModel>;
const HouseParts = houseParts as unknown as Record<string, LibraryFile>;
const Images = modelList.images as Record<string, LibraryFile>;
const Textures = libraryTextures.files as Record<string, string>;
/** Files asked for by their path in the library, and their bundled copies */
const Files = libraryFiles as Record<string, string>;

/**
 * Everything seen or heard comes from meshmoor through R2, so it can be changed without deploying this app.
 * If R2 can't be reached, the copies bundled with the app are used. That is never quiet: a file the library
 * does not have is an error on the console, or nobody would notice that the live site shows old copies (#270).
 */
export default new class ModelLibrary {
	private files: Record<string, string> = {};
	private isListLoaded: boolean = false;
	private readonly missing: Set<string> = new Set();
	private readonly pinnedLists: Map<string, Promise<Record<string, string>>> = new Map();
	public ready: Promise<void> = Promise.resolve();
	private textureList: Promise<Record<string, string>> = null;

	public connect(): void {
		this.ready = this.fetchFileList().catch(e => {
			console.error('Model library is not available, using bundled copies of everything', e);
		});
	}

	public getImageNames(): string[] {
		return Object.keys(Images);
	}

	public getImageURLs(name: string): string[] {
		return Images[name] ? this.getURLs(Images[name]) : [];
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

		if (!remote) {
			this.reportMissing(path);
		}

		return remote ? [`${LibraryURL}o/${remote}`, local] : [local];
	}

	public getBoundingBox(name: string): AABB3D {
		const {min, max} = Models[name];

		return new AABB3D(new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
	}

	public async loadModel(name: string): Promise<GLBGeometry> {
		return this.loadFile(Models[name], name);
	}

	private async loadFile(file: LibraryFile, name: string): Promise<GLBGeometry> {
		await this.ready;

		return ModelLibrary.loadFirst(this.getURLs(file), name, parseGLB);
	}

	/** The first of the addresses that works. An unreadable file counts as one that is not there */
	private static async loadFirst<T>(urls: string[], name: string, read: (data: ArrayBuffer) => T): Promise<T> {
		for (const url of urls) {
			try {
				const response = await fetch(url);

				if (!response.ok) {
					throw new Error(`Status: ${response.status}`);
				}

				return read(await response.arrayBuffer());
			} catch (e) {
				console.error(`Failed to load ${url}`, e);
			}
		}

		throw new Error(`Failed to load ${name}`);
	}

	/** A part of the townhouses: no size is known for these, they are only used to build whole houses */
	public async loadHousePart(name: string): Promise<GLBGeometry> {
		return this.loadFile(HouseParts[name], name);
	}

	/**
	 * Any file by its path in the library. It has to be in `libraryFiles.json`, which gives it a bundled copy
	 * @param ref take it from this commit of the library instead of the one all models are pinned to
	 */
	public async loadRemote(path: string, ref?: string): Promise<ArrayBuffer> {
		await this.ready;

		const files = ref ? await this.fetchPinnedList(ref).catch((): Record<string, string> => null) : this.files;

		return this.loadFromList(path, files, ref ? files !== null : this.isListLoaded);
	}

	/** Like `loadRemote`, but from the newest list of the library: for files younger than the commit the models are pinned to */
	public async loadNewest(path: string): Promise<ArrayBuffer> {
		const list = await this.fetchJSON('v/main.json', PatientTimeout).catch((): {files: Record<string, string>} => null);

		return this.loadFromList(path, list?.files, list !== null);
	}

	private loadFromList(path: string, files: Record<string, string>, isListLoaded: boolean): Promise<ArrayBuffer> {
		const remote = files?.[path];
		const local = Files[path];

		if (!remote && isListLoaded) {
			this.reportMissing(path);
		}

		if (!local) {
			console.error(`No bundled copy, add it to libraryFiles.json: ${path}`);
		}

		return ModelLibrary.loadFirst(
			[remote && `${LibraryURL}o/${remote}`, local].filter(Boolean), path, data => data
		);
	}

	/** Once for each file. When the whole list is missing, `connect` has said so already */
	private reportMissing(path: string): void {
		if (this.isListLoaded && !this.missing.has(path)) {
			this.missing.add(path);
			console.error(`Not in the model library, using the bundled copy: ${path}`);
		}
	}

	/** The list of one commit never changes: asked for once, however many files are taken from it */
	private fetchPinnedList(ref: string): Promise<Record<string, string>> {
		let list = this.pinnedLists.get(ref);

		if (!list) {
			list = this.fetchJSON(`r/${ref}.json`).then(json => json.files);
			list.catch(() => this.pinnedLists.delete(ref));
			this.pinnedLists.set(ref, list);
		}

		return list;
	}

	private getURLs(file: LibraryFile): string[] {
		const remote = this.files[file.path];

		if (!remote) {
			this.reportMissing(file.path);
		}

		return remote ? [`${LibraryURL}o/${remote}`, file.local] : [file.local];
	}

	private async fetchFileList(): Promise<void> {
		const {ref} = await this.fetchJSON(`v/${LibraryGame}/version.json`);

		if (!/^[0-9a-f]{40}$/.test(ref)) {
			throw new Error('Invalid model library version');
		}

		this.files = (await this.fetchJSON(`r/${ref}.json`)).files;
		this.isListLoaded = true;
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
