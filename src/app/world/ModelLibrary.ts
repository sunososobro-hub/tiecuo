import '../../../partmoor/load/assets.js';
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
import {applyOwnRide} from "~/lib/game/ownRide";
import {applyRideHelp} from "~/lib/game/rideHelp";
import {applyRun} from "~/lib/game/run";
import {applyFreeway} from "~/lib/game/freeway";
import {applyDuel} from "~/lib/game/duel";
import {applyWeather} from "~/lib/game/weather";
import {applyGuess} from "~/lib/game/guess";
import {soundFiles} from "../../street/sounds";
import {setGroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import unzip from './unzip';

const LibraryGame = 'tiecuo';
/** Which parts the game uses and its numbers: ours, not the library's (#679) */
const ConfigURL = '/config.json';
// The clock also runs while the main thread is busy drawing: 4 s was too short for a slow device, which then used only bundled files
const LibraryTimeout = 20000;
/** The config, and the second try, with the pinned version. If the newest list did not come, the library is most likely down */
const PinnedTimeout = 8000;
/** The start does not wait for the library longer than this */
const FirstFrameTimeout = 4000;

/** Which file each thing of the game uses unless the list on R2 says otherwise, by its code name (docs/models.md) */
const Slots = modelSlots.models as Record<string, string>;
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

type Level = 'near' | 'mid' | 'far';

/**
 * Everything seen or heard comes from meshmoor through R2, so it can be changed without deploying this app.
 * If R2 can't be reached, the copies bundled with the app are used. That is never quiet: a file the library
 * does not have is an error on the console, or nobody would notice that the live site shows old copies (#270).
 * Where a file is, what the config swaps and how the _mid/_far copies follow is `assets` of partmoor (#1388); here are the names of this game.
 */
export default new class ModelLibrary {
	// by path, not by code name: who asks for a path and who asks for a code name on it get the same file
	private readonly assets = Partmoor.createAssets({
		game: LibraryGame,
		newest: !Config.LibraryIsPinned,
		slots: Slots,
		copies: Files,
		shapes: Models,
		levelCopyFirst: true,
		listMs: LibraryTimeout,
		pinnedMs: PinnedTimeout,
		setup: () => this.tuned = this.fetchConfig().catch(e => {
			console.warn('No config, using the usual models and numbers', e);
		}),
		onMissing: path => console.error(`Not in the model library, using the bundled copy: ${path}`),
		onError: (message, e) => console.error(`Model library: ${message}`, e)
	});
	public ready: Promise<void> = Promise.resolve();
	/** The config has come or been given up on: `Tuning` holds what it says */
	public tuned: Promise<void> = Promise.resolve();

	/** The list this game is running with. Null while it has not come, or when only the bundled copies are used */
	public get loaded(): AssetVersion {
		return this.assets.loaded;
	}

	public connect(): void {
		this.ready = this.assets.open().then(() => undefined);
	}

	/** The list and the config have come, or the library is too slow to hold up the start for it */
	public async waitForStart(): Promise<void> {
		await Promise.race([this.ready, new Promise(resolve => setTimeout(resolve, FirstFrameTimeout))]);
	}

	/** How many files the library's list did not have, so the bundled copy stands in */
	public getMissingCount(): number {
		return this.assets.missing.length;
	}

	/** What a game started now would get, to compare with `loaded` */
	public fetchNewest(): Promise<AssetVersion> {
		return this.assets.latest();
	}

	public getImageNames(): string[] {
		return Object.keys(Images);
	}

	public getImageURLs(name: string): string[] {
		return Images[name] ? this.assets.known(Images[name].path, {copy: Images[name].local}) : [];
	}

	/**
	 * Where to get a flat texture, best first. `local` is its bundled copy
	 */
	public async getTextureURLs(local: string): Promise<string[]> {
		const path = Textures[local];

		if (!path) {
			return [local];
		}

		await this.ready;

		return this.assets.known(path, {copy: local});
	}

	public getBoundingBox(name: string): AABB3D {
		const {min, max} = this.assets.shape(name);

		return new AABB3D(new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
	}

	/** `level` picks the _mid/_far copy meshmoor keeps beside the model, when there is one; near is the model itself */
	public async loadModel(name: string, level: Level = 'near'): Promise<GLBGeometry> {
		return this.loadModelAs(name, parseGLB, level);
	}

	/** The same for who wants more of the file than `parseGLB` reads. Where `read` throws, the next best copy is tried */
	public async loadModelAs<T>(name: string, read: (data: ArrayBuffer) => T, level: Level = 'near'): Promise<T> {
		return this.load(Models[name].path, read, level);
	}

	/** Things to put around a model, by the name of their own model: x, y, z and turn in degrees */
	public getSockets(name: string): Record<string, number[][]> {
		return this.assets.shape(name).sockets ?? {};
	}

	private load<T>(path: string, read: (data: ArrayBuffer) => T, level?: Level): Promise<T> {
		return this.assets.load(path, {level, read: async data => read(await unzip(data))});
	}

	/** A part of the townhouses: no size is known for these, they are only used to build whole houses */
	public async loadHousePart(name: string): Promise<GLBGeometry> {
		return this.load(HouseParts[name].path, parseGLB);
	}

	/**
	 * Any file by its path in the library. It has to be in `libraryFiles.json`, which gives it a bundled copy
	 * @param isDetail there is a simpler one with a copy, shown in its place when the library cannot be reached
	 */
	public async loadRemote(path: string, isDetail: boolean = false): Promise<ArrayBuffer> {
		if (!Files[path] && !isDetail) {
			console.error(`No bundled copy, add it to libraryFiles.json: ${path}`);
		}

		return this.load(path, data => data);
	}

	/** The same: for branches begun before there was only one list (#270) */
	public loadNewest(path: string): Promise<ArrayBuffer> {
		return this.loadRemote(path);
	}

	/** `/config.json` is src/resources/config.json of this repo, served with the site: change a path there to swap a model, a `file` under `sounds` or `assets` to swap a sound or a picture, a number under `tuning` or `materials`, a whole style under `look` and `looks`, or one object's ground under `ground` */
	private async fetchConfig(): Promise<void> {
		const config = await ModelLibrary.fetchJSON(ConfigURL);
		const {models, sounds, assets, ground, credit, contact, spawn, survival, scenery, duel, guess, weather, ownRide, rideHelp, run, freeway} = config;
		const {tuning, materials} = withLook(config, undefined, isIslandShown() ? 'scenery' : null);

		applyTuning(tuning);
		applyCredit(credit);
		applyContact(contact);
		applySpawn(spawn);
		applySurvival(survival);
		applyScenery(scenery);
		applyDuel(duel);
		applyGuess(guess);
		applyWeather(weather);
		applyOwnRide(ownRide);
		applyRideHelp(rideHelp);
		applyRun(run);
		applyFreeway(freeway);
		applyMaterials(materials);
		setGroundChoices(ground);

		// An entry is a path, or {path, min, max, sockets} when the swapped model's size or mounts differ
		this.assets.swap(models);
		this.assets.swap(assets, AssetSlots);
		// The usual file of a sound is the one written in street/sounds.js, which has the bundled copy
		this.assets.swap(sounds, Object.fromEntries(Object.entries(soundFiles() as Record<string, {file: string}>).map(([code, {file}]) => [code, file])));
	}

	private static async fetchJSON(path: string): Promise<any> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), PinnedTimeout);

		try {
			const response = await fetch(path, {signal: controller.signal, cache: 'no-cache'});

			if (!response.ok) {
				throw new Error(`${path}: ${response.status}`);
			}

			return await response.json();
		} finally {
			clearTimeout(timer);
		}
	}
};
