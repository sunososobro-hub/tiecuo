import modelList from '~/resources/models.json';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const LibraryURL = 'https://models.jovenven.com/';
const LibraryGame = 'tiecuo';
const LibraryTimeout = 4000;

interface LibraryFile {
	path: string;
	local: string;
}

interface LibraryModel extends LibraryFile {
	min: number[];
	max: number[];
}

const Models = modelList.models as Record<string, LibraryModel>;
const Images = modelList.images as Record<string, LibraryFile>;

/**
 * Models come from meshmoor through R2, so they can be changed without deploying this app.
 * If R2 can't be reached, the copies bundled with the app are used.
 */
export default new class ModelLibrary {
	private files: Record<string, string> = {};
	public ready: Promise<void> = Promise.resolve();

	public connect(): void {
		this.ready = this.fetchFileList().catch(e => {
			console.warn('Model library is not available, using bundled models', e);
		});
	}

	public getImageNames(): string[] {
		return Object.keys(Images);
	}

	public getImageURLs(name: string): string[] {
		return Images[name] ? this.getURLs(Images[name]) : [];
	}

	public getBoundingBox(name: string): AABB3D {
		const {min, max} = Models[name];

		return new AABB3D(new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
	}

	public async loadModel(name: string): Promise<GLBGeometry> {
		await this.ready;

		for (const url of this.getURLs(Models[name])) {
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

	private getURLs(file: LibraryFile): string[] {
		const remote = this.files[file.path];

		return remote ? [`${LibraryURL}o/${remote}`, file.local] : [file.local];
	}

	private async fetchFileList(): Promise<void> {
		const {ref} = await this.fetchJSON(`v/${LibraryGame}/version.json`);

		if (!/^[0-9a-f]{40}$/.test(ref)) {
			throw new Error('Invalid model library version');
		}

		this.files = (await this.fetchJSON(`r/${ref}.json`)).files;
	}

	private async fetchJSON(path: string): Promise<any> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), LibraryTimeout);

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
