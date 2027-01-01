import modelList from '~/resources/models.json';
import houseParts from '~/resources/houseParts.json';
import libraryTextures from '~/resources/libraryTextures.json';
import libraryFiles from '~/resources/libraryFiles.json';
import modelSlots from '~/resources/modelSlots.json';
import assetSlots from '~/resources/assetSlots.json';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import Config from "~/app/Config";
import {applyContact, applyCredit} from "~/lib/game/credit";
import {applyMaterials, applyTuning} from "~/lib/game/tuning";
import {withLook} from "~/lib/game/look";
import {isIslandShown} from "~/lib/scenery/island";
import {applyScenery, applySpawn, applySurvival} from "~/lib/game/mode";
import {applyDuel} from "~/lib/game/duel";
import {applyGuess} from "~/lib/game/guess";
import {soundFiles} from "../../street/sounds";
import {setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import unzip from './unzip';

const LibraryURL = 'https://models.jovenven.com/';
const LibraryGame = 'tiecuo';
/** Which parts the game uses and its numbers: ours, not the library's (#679) */
const ConfigURL = '/config.json';
// The clock also runs while the main thread is busy drawing: 4 s was too short for a slow device, which then used only bundled files
const LibraryTimeout = 20000;
/** The second try, with the pinned version. If the newest list did not come, the library is most likely down */
const PinnedTimeout = 8000;
/** The very first pictures hold up the start: they do not wait for the library longer than this */
const FirstFrameTimeout = 4000;

/** Which file each thing of the game uses unless the list on R2 says otherwise, by its code name (docs/models.md) */
const Slots = modelSlots.models as Record<string, string>;
const SlotPaths = new Set(Object.values(Slots));
/** The same for textures, pictures and data files (#467) */
const AssetSlots = assetSlots.assets as Record<string, string>;

interface LibraryFile {
	path: string;
	local: string;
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
/** The bundled copy of every file, by its path in the library: models and house parts can be asked for that way too */
const Files: Record<string, string> = {
	...libraryFiles,
	...Object.fromEntries([...Object.values(Models), ...Object.values(HouseParts)].map(({path, local}) => [path, local]))
};

export interface AssetVersion {
	/** meshmoor commit of the list */
	ref: string;
	/** When that commit was made; lists from before 2026-12-27 do not say */
	date?: string;
}

/**
 * Everything seen or heard comes from meshmoor through R2, so it can be changed without deploying this app.
 * If R2 can't be reached, the copies bundled with the app are used. That is never quiet: a file the library
 * does not have is an error on the console, or nobody would notice that the live site shows old copies (#270).
 */
export default new class ModelLibrary {
	private files: Record<string, string> = {};
	/** Files swapped by the config: the usual path in the library to the one to use instead */
	private swaps: Record<string, string> = {};
	/** Size and sockets that come with a swapped model, by code name: they follow the model, not the slot (#348) */
	private swappedShape: Record<string, {min?: number[]; max?: number[]; sockets?: Record<string, number[][]>}> = {};
	private isListLoaded: boolean = false;
	private readonly missing: Set<string> = new Set();
	/** The list this game is running with. Null while it has not come, or when only the bundled copies are used */
	public loaded: AssetVersion = null;
	public ready: Promise<void> = Promise.resolve();
	/** The config has come or been given up on: `Tuning` holds what it says */
	public tuned: Promise<void> = Promise.resolve();

	public connect(): void {
		// the list is asked for first, as before
		const list = this.fetchFileList().catch(e => {
			console.error('Model library is not available, using bundled copies of everything', e);
		});

		this.tuned = this.fetchSwaps().catch(e => {
			console.warn('No config, using the usual models and numbers', e);
		});
		this.ready = Promise.all([list, this.tuned]).then(() => undefined);
	}

	/** How many files the library's list did not have, so the bundled copy stands in */
	public getMissingCount(): number {
		return this.missing.size;
	}

	/** What a game started now would get, to compare with `loaded` */
	public async fetchNewest(): Promise<AssetVersion> {
		if (!Config.LibraryIsPinned) {
			const {ref, date} = await this.fetchJSON('v/main.json', PinnedTimeout, 'no-store');

			return {ref, date};
		}

		const {ref} = await this.fetchJSON(`v/${LibraryGame}/version.json`, PinnedTimeout, 'no-store');

		return {ref};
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

		return [...this.remoteURLs(path), local];
	}

	public getBoundingBox(name: string): AABB3D {
		const shape = this.swappedShape[name];
		const min = shape?.min ?? Models[name].min;
		const max = shape?.max ?? Models[name].max;

		return new AABB3D(new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
	}

	/** `level` picks the _mid/_far copy meshmoor keeps beside the model, when there is one; near is the model itself */
	public async loadModel(name: string, level: 'near' | 'mid' | 'far' = 'near'): Promise<GLBGeometry> {
		return this.loadModelAs(name, parseGLB, level);
	}

	/** The same for who wants more of the file than `parseGLB` reads. Where `read` throws, the next best copy is tried */
	public async loadModelAs<T>(name: string, read: (data: ArrayBuffer) => T, level: 'near' | 'mid' | 'far' = 'near'): Promise<T> {
		const file = Models[name];

		if (level !== 'near') {
			await this.ready;
			const path = file.path.replace(/\.glb$/, `_${level}.glb`);
			const paths = this.swappedLevel(path) ?? [path];
			const urls = paths.filter(p => this.files[p]).map(p => `${LibraryURL}o/${this.files[p]}`);

			return ModelLibrary.loadFirst([...new Set([...urls, Files[path], ...this.getURLs(file)].filter(Boolean))], name, read);
		}

		await this.ready;

		return ModelLibrary.loadFirst(this.getURLs(file), name, read);
	}

	/** Things to put around a model, by the name of their own model: x, y, z and turn in degrees */
	public getSockets(name: string): Record<string, number[][]> {
		return this.swappedShape[name]?.sockets ?? Models[name]?.sockets ?? {};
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

				return read(await unzip(await response.arrayBuffer()));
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
	 * @param isDetail there is a simpler one with a copy, shown in its place when the library cannot be reached
	 */
	public async loadRemote(path: string, isDetail: boolean = false): Promise<ArrayBuffer> {
		await this.ready;

		const remotes = this.remoteURLs(path);
		const local = Files[path];

		if (!local && !isDetail) {
			console.error(`No bundled copy, add it to libraryFiles.json: ${path}`);
		}

		return ModelLibrary.loadFirst([...remotes, local].filter(Boolean), path, data => data);
	}

	/** The same: for branches begun before there was only one list (#270) */
	public loadNewest(path: string): Promise<ArrayBuffer> {
		return this.loadRemote(path);
	}

	/** Once for each file. When the whole list is missing, `connect` has said so already */
	private reportMissing(path: string): void {
		if (this.isListLoaded && !this.missing.has(path)) {
			this.missing.add(path);
			console.error(`Not in the model library, using the bundled copy: ${path}`);
		}
	}

	private getURLs(file: LibraryFile): string[] {
		return [...this.remoteURLs(file.path), file.local];
	}

	/** Where the library has a file, best first: the one swapped in, then the usual one */
	private remoteURLs(path: string): string[] {
		const swapped = this.swaps[path] ? [this.swaps[path]] : this.swappedLevel(path) ?? [];
		const paths = [...swapped, path];

		return paths.filter(p => {
			if (!this.files[p]) {
				this.reportMissing(p);
			}

			return this.files[p];
		}).map(p => `${LibraryURL}o/${this.files[p]}`);
	}

	/**
	 * The _mid/_far copy follows its model (#348): when the model is swapped, this is the same copy of the new one if the
	 * library has it, and then the new one itself. Null when nothing is swapped, or when the copy has a code name of its own
	 */
	private swappedLevel(path: string): string[] {
		const [, model, level] = path.match(/^(.+)(_mid|_far)\.glb$/) ?? [];
		const swapped = model && !SlotPaths.has(path) && this.swaps[`${model}.glb`];

		if (!swapped) {
			return null;
		}

		return [swapped.replace(/\.glb$/, `${level}.glb`), swapped].filter((p, i) => i === 1 || this.files[p]);
	}

	/** `/config.json` is src/resources/config.json of this repo, served with the site: change a path there to swap a model, a `file` under `sounds` or `assets` to swap a sound or a picture, a number under `tuning` or `materials`, a whole style under `look` and `looks`, or one object's ground under `ground` */
	private async fetchSwaps(): Promise<void> {
		const config = await this.fetchJSON(ConfigURL, PinnedTimeout, 'no-cache', '');
		const {models, sounds, assets, ground, credit, contact, spawn, survival, scenery, duel, guess} = config;
		const {tuning, materials} = withLook(config, undefined, isIslandShown() ? 'scenery' : null);

		applyTuning(tuning);
		applyCredit(credit);
		applyContact(contact);
		applySpawn(spawn);
		applySurvival(survival);
		applyScenery(scenery);
		applyDuel(duel);
		applyGuess(guess);
		applyMaterials(materials);
		setGroundChoices(ground);

		// An entry is a path, or {path, min, max, sockets} when the swapped model's size or mounts differ
		for (const [name, entry] of Object.entries(models as Record<string, any>)) {
			const path = typeof entry === 'string' ? entry : entry?.path;

			if (Slots[name] && path && Slots[name] !== path) {
				this.swaps[Slots[name]] = path;

				if (typeof entry === 'object') {
					this.swappedShape[name] = entry;
				}
			}
		}

		for (const [code, entry] of Object.entries((assets ?? {}) as Record<string, {file?: string}>)) {
			const from = AssetSlots[code];

			if (from && entry?.file && entry.file !== from) {
				this.swaps[from] = entry.file;
			}
		}

		// The usual file of a sound is the one written in street/sounds.js, which has the bundled copy
		const usual: Record<string, {file: string}> = soundFiles();

		for (const [code, entry] of Object.entries((sounds ?? {}) as Record<string, {file?: string}>)) {
			const from = usual[code]?.file;

			if (from && entry?.file && entry.file !== from) {
				this.swaps[from] = entry.file;
			}
		}
	}

	/** The newest list, so that whatever is in the library is in the game. The pinned version is for the release, and for when that one is broken */
	private async fetchFileList(): Promise<void> {
		if (!Config.LibraryIsPinned) {
			try {
				this.setList(await this.fetchJSON('v/main.json', LibraryTimeout, 'no-cache'));

				return;
			} catch (e) {
				console.error('No newest list of the model library, trying the pinned version', e);
			}
		}

		const timeout = Config.LibraryIsPinned ? LibraryTimeout : PinnedTimeout;
		const {ref} = await this.fetchJSON(`v/${LibraryGame}/version.json`, timeout, 'no-cache');

		if (!/^[0-9a-f]{40}$/.test(ref)) {
			throw new Error('Invalid model library version');
		}

		this.setList({ref, ...await this.fetchJSON(`r/${ref}.json`, timeout)});
	}

	private setList({ref, date, files}: AssetVersion & {files: Record<string, string>}): void {
		if (!files || Object.keys(files).length === 0) {
			throw new Error('Empty list');
		}

		this.files = files;
		this.isListLoaded = true;
		this.loaded = {ref, date};
	}

	private async fetchJSON(path: string, timeout: number = LibraryTimeout, cache: RequestCache = 'default', base: string = LibraryURL): Promise<any> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeout);

		try {
			const response = await fetch(base + path, {signal: controller.signal, cache});

			if (!response.ok) {
				throw new Error(`${path}: ${response.status}`);
			}

			return await response.json();
		} finally {
			clearTimeout(timer);
		}
	}
};
