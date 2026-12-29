import placeholders from '~/resources/placeholders.json';
import {savesMemory} from "~/app/three/engineChoice";
import ModelLibrary from "~/app/world/ModelLibrary";

export type ResourceJSON = Record<string, {url: string; type: string}>;
export type ResourceImage = HTMLImageElement | ImageBitmap;

type ImageListener = (image: HTMLImageElement) => void;

// Small data textures which look broken when blurred, so they are loaded before the first frame
const EssentialImages: string[] = ['fontSDF', 'noise', 'blue_noise_rgba', 'biomeMap'];
// Only visible at night, so if they are asked for at the start they come after everything else
const LastImagesPrefix = 'starmap';
const ParallelRequests = 8;

export default new class ResourceLoader {
	private readonly images: Map<string, HTMLImageElement> = new Map();
	private readonly placeholders: Map<string, ImageBitmap> = new Map();
	private readonly urls: Map<string, string> = new Map();
	private readonly listeners: Map<string, ImageListener[]> = new Map();
	// Images which only one kind of thing on the map uses wait until it is there (#7)
	private readonly waiting: Set<string> = new Set();
	private readonly wanted: Set<string> = new Set();
	private queue: string[] = null;

	public addFromJSON(resources: ResourceJSON): void {
		for (const [name, {url}] of Object.entries(resources)) {
			this.urls.set(name, url);
		}
	}

	/** Returns the image, or its tiny blurred version if it hasn't been loaded yet */
	public get(name: string): ResourceImage {
		const image = this.images.get(name) ?? this.placeholders.get(name) ?? this.placeholders.get('');

		if (!image) {
			throw new Error('Placeholders are not ready');
		}

		return image;
	}

	/**
	 * Calls back once the full size image is there. Does nothing if get() already returns it
	 * @param onDemand the image is only loaded after request(), unless someone else listens for it without this
	 */
	public onImageLoad(name: string, listener: ImageListener, onDemand: boolean = false): void {
		if (this.images.has(name)) {
			return;
		}

		if (onDemand) {
			this.waiting.add(name);
		} else {
			this.wanted.add(name);
		}

		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
	}

	/** Something that uses this image is there now */
	public request(name: string): void {
		if (this.wanted.has(name)) {
			return;
		}

		this.wanted.add(name);

		// before loadRemaining it is taken along with the rest, after it on its own
		if (this.queue && this.waiting.has(name) && !this.images.has(name)) {
			this.loadByName(name);
		}
	}

	/** Loads the minimum needed to show the map */
	public async loadEssentials(onProgress: (progress: number) => void): Promise<void> {
		let loaded = 0;
		const tasks: Promise<void>[] = [
			this.createPlaceholders(),
			...EssentialImages.map(name => this.loadByName(name))
		];

		await Promise.all(tasks.map(task => task.then(() => onProgress(++loaded / tasks.length))));
	}

	/** Loads everything else while the map is already being shown */
	public async loadRemaining(): Promise<void> {
		await ModelLibrary.ready;

		for (const name of ModelLibrary.getImageNames()) {
			this.urls.set(name, null);
		}

		const isLast = (name: string): boolean => name.startsWith(LastImagesPrefix);
		const names = Array.from(this.urls.keys()).filter(name => (
			!this.images.has(name) && (!this.waiting.has(name) || this.wanted.has(name)) &&
			// the rest is for the old engine
			(!savesMemory || this.listeners.has(name))
		));
		const queue = this.queue = [...names.filter(name => !isLast(name)), ...names.filter(isLast)];

		const work = async (): Promise<void> => {
			while (queue.length > 0) {
				await this.loadByName(queue.shift());
			}
		};

		await Promise.all(Array.from({length: ParallelRequests}, work));
	}

	private async createPlaceholders(): Promise<void> {
		const transparent = new ImageData(1, 1);
		this.placeholders.set('', await createImageBitmap(transparent));

		await Promise.all(Object.entries(placeholders).map(async ([name, url]) => {
			const image = await ResourceLoader.loadImage(url);
			this.placeholders.set(name, await createImageBitmap(image));
		}));
	}

	private async loadByName(name: string): Promise<void> {
		const url = this.urls.get(name);
		const candidates = url ? await ModelLibrary.getTextureURLs(url, EssentialImages.includes(name)) : ModelLibrary.getImageURLs(name);

		for (const candidate of candidates) {
			try {
				const image = await ResourceLoader.loadImage(candidate);

				// whoever listens takes what they need from it: kept here it could stay decoded, a quarter of a gigabyte in all (#593)
				if (!savesMemory || EssentialImages.includes(name)) {
					this.images.set(name, image);
				}

				this.listeners.get(name)?.forEach(listener => listener(image));
				this.listeners.delete(name);

				return;
			} catch (e) {
				console.error(`Failed to load ${candidate}`);
			}
		}
	}

	private static async loadImage(url: string): Promise<HTMLImageElement> {
		const image = new Image();

		image.crossOrigin = 'anonymous';
		image.src = url;
		await image.decode();

		return image;
	}
};
