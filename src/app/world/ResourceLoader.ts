import placeholders from '~/resources/placeholders.json';
import ModelLibrary from "~/app/world/ModelLibrary";

export type ResourceJSON = Record<string, {url: string; type: string}>;
export type ResourceImage = HTMLImageElement | ImageBitmap;

type ImageListener = (image: HTMLImageElement) => void;

// Small data textures which look broken when blurred, so they are loaded before the first frame
const EssentialImages: string[] = ['fontSDF', 'noise', 'blue_noise_rgba', 'biomeMap'];
// Only visible at night and the largest files, so they are loaded after everything else
const LastImagesPrefix = 'starmap';
const ParallelRequests = 8;

export default new class ResourceLoader {
	private readonly images: Map<string, HTMLImageElement> = new Map();
	private readonly placeholders: Map<string, ImageBitmap> = new Map();
	private readonly urls: Map<string, string> = new Map();
	private readonly listeners: Map<string, ImageListener[]> = new Map();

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

	/** Calls back once the full size image is there. Does nothing if get() already returns it */
	public onImageLoad(name: string, listener: ImageListener): void {
		if (this.images.has(name)) {
			return;
		}

		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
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
		const names = Array.from(this.urls.keys()).filter(name => !this.images.has(name));
		const queue = [...names.filter(name => !isLast(name)), ...names.filter(isLast)];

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
		const candidates = url ? [url] : ModelLibrary.getImageURLs(name);

		for (const candidate of candidates) {
			try {
				const image = await ResourceLoader.loadImage(candidate);

				this.images.set(name, image);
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
