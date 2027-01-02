import {createHash} from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {BackRooms, GroundRooms, Rooms, UpperRooms} from "~/app/world/interiors/furnish";
import {soundFiles} from "../../street/sounds";

// Everything the player sees or hears comes from the model library (CLAUDE.md, #270). This fails when something is left out.
// If a file is missing or old: put it into meshmoor's main, add its line to the list it belongs to (see tools/library.mjs),
// then `node tools/library.mjs <meshmoor checkout>`

const Source = path.join(__dirname, '../..');
const Resources = path.join(Source, 'resources');
const Media = /\.(glb|gltf|bin|obj|fbx|webp|png|jpe?g|gif|svg|ktx2?|hdr|wav|mp3|ogg|m4a|flac)$/i;
/** Fonts and icons are not part of the rule */
const Exempt = ['/images/favicon.png', '/images/icon-192.png'];
/** Files that still put a shape together out of boxes, and the issue that ends it. Do not add to it: make the model in meshmoor */
const BuiltInCode: Record<string, string> = {
	'app/objects/models/HouseModels.ts': 'the builder itself: houses grow by rules out of parts of the library'
};

const read = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));
const walk = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
	const full = path.join(folder, entry.name);

	return entry.isDirectory() ? walk(full) : [full];
});
const blobName = (file: string): string => {
	const data = fs.readFileSync(file);

	return createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex') + path.extname(file).toLowerCase();
};

const models = read(path.join(Resources, 'models.json'));
const textures: Record<string, string> = read(path.join(Resources, 'libraryTextures.json')).files;
const files: Record<string, string> = read(path.join(Resources, 'libraryFiles.json'));
const modelFiles: {path: string; local: string}[] = [
	...Object.values(models.models), ...Object.values(models.images), ...Object.values(read(path.join(Resources, 'houseParts.json')))
] as {path: string; local: string}[];
const all = [
	...modelFiles,
	...Object.entries(textures).map(([local, file]) => ({path: file, local})),
	...Object.entries(files).map(([file, local]) => ({path: file, local}))
];
const {files: stored}: {files: Record<string, string>} = read(path.join(Source, '../tools/library-list.json'));
const code = walk(Source).filter(file => /\.(ts|tsx|js)$/.test(file) && !/\.test\.ts$/.test(file) && !file.includes('partmoor'));

/** What the live site reads. Without a network the copy in tools/ has to do */
async function fetchLive(name: string): Promise<any> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 3000);

	try {
		const response = await (globalThis as any).fetch(`https://models.jovenven.com/v/${name}`, {signal: controller.signal});

		return response.ok ? await response.json() : null;
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

it('finds every file in the library', async () => {
	const live = (await fetchLive('main.json'))?.files;

	for (const list of live ? [stored, live] : [stored]) {
		expect(all.map(file => file.path).filter(file => !list[file])).toEqual([]);
	}
}, 10000);

it('has a bundled copy of every file, the same as in the library', () => {
	expect(all.filter(({local}) => !fs.existsSync(path.join(Resources, local))).map(file => file.path)).toEqual([]);
	expect(all.filter(file => blobName(path.join(Resources, file.local)) !== stored[file.path]).map(file => file.path)).toEqual([]);
});

it('has a place in the library for every flat texture', () => {
	const urls = (Object.values(read(path.join(Resources, 'resources.json'))) as {url: string}[]).map(({url}) => url);

	expect(urls.filter(url => !textures[url] && !Exempt.includes(url))).toEqual([]);
});

// all rights reserved, so they cannot be in the library, which is CC0 (#328, LICENSE-RESERVED.md)
const Reserved = ['/reserved/home-bg.jpg', '/reserved/home-dive.jpg', '/reserved/home-guess.jpg'];
// temporary stand-ins decided in #1033, until meshmoor#440 has the models; templeAssets.test.ts holds the folder to temple.json
// and the town around the temple as it was (#1194), held to its settings by town.test.ts
const Temporary = ['/reserved/temple/', '/reserved/town/'];

it('has no model, picture or sound in this repo that is not from the library', () => {
	const known = new Set([...all.map(file => file.local), ...Exempt]);

	expect(walk(Source).filter(file => Media.test(file)).map(file => `/${path.relative(Resources, file)}`)
		.filter(file => !known.has(file) && !Reserved.includes(file) && !Temporary.some(folder => file.startsWith(folder)))).toEqual([]);
});

it('knows every place in the library that is written in the code', () => {
	const known = all.map(file => file.path);
	const inLibrary = Object.keys(stored);
	const unknown: string[] = [];

	for (const file of code) {
		// the sample street always takes the newest list and has no copies, and puts its names together in more ways
		const isSample = path.relative(Source, file).startsWith('street');
		let text = fs.readFileSync(file, 'utf8');

		for (const [, name, value] of text.matchAll(/const (\w+) = '((?:base|styles)\/[^'\n]*)'/g)) {
			text = text.split(`\${${name}}`).join(value);
		}

		for (const [, place] of text.matchAll(/['"`]((?:base|styles)\/[\w@./-]*)/g)) {
			// the start of a name is fine when something on the list begins with it; ModelLibrary complains about the rest when it is asked for
			if (isSample ? !inLibrary.some(one => one.startsWith(place)) :
				!known.some(one => /\.\w+$/.test(place) ? one === place : one.startsWith(place))) {
				unknown.push(`${path.relative(Source, file)}: ${place}`);
			}
		}
	}

	expect(unknown).toEqual([]);
});

it('has the furniture of every room and every sound of the street', () => {
	const shelf = 'styles/modern/realistic/';
	const items = Object.assign({}, ...Object.values(read(path.join(Resources, files[`${shelf}index.json`])).categories)
		.map((category: any) => category.items));
	const wanted = new Set([...GroundRooms, ...BackRooms, ...UpperRooms].flatMap(room => Rooms[room].flat()));
	// the altar table stands on another shelf of the library (loadFurniture.ts)
	const elsewhere: Record<string, string> = {altar_table: 'styles/taiwan/realistic/furniture/altar_table.glb'};

	expect([...wanted].filter(model => !files[elsewhere[model] ?? shelf + items[model]?.file])).toEqual([]);

	const sounds = fs.readFileSync(path.join(Source, 'street/sounds.js'), 'utf8');
	const names = (table: string): string[] => [...sounds.match(new RegExp(`${table} = \\{([\\s\\S]*?)\\n\\};`))[1]
		.matchAll(/^\t(\w+):/gm)].map(match => match[1]);
	const wantedSounds = [
		...Object.values(soundFiles() as Record<string, {file: string}>).map(({file}) => file.replace(/^base\/sfx\/|\.wav$/g, '')),
		...names('FIGHT').map(name => `fight/fight_${name}`),
		...['wind_loop', 'air_loop', 'wind_gust'].map(name => `ambience/${name}`)
	];

	expect(wantedSounds.length).toBeGreaterThan(10);
	expect(wantedSounds.filter(name => !files[`base/sfx/${name}.wav`])).toEqual([]);
});

it('has the pictures that lie beside the furniture models', () => {
	const missing: string[] = [];

	for (const [file, local] of Object.entries(files).filter(([name]) => name.includes('/furniture/') && name.endsWith('.glb'))) {
		const data = fs.readFileSync(path.join(Resources, local));
		const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());

		for (const material of gltf.materials ?? []) {
			const texture = gltf.textures?.[material.pbrMetallicRoughness?.baseColorTexture?.index];
			const uri = gltf.images?.[texture?.extensions?.EXT_texture_webp?.source ?? texture?.source]?.uri;

			if (uri && !files[path.posix.join(path.posix.dirname(file), uri)]) {
				missing.push(`${file}: ${uri}`);
			}
		}
	}

	expect(missing).toEqual([]);
});

it('builds no new shapes in code', () => {
	const builders = code.filter(file => file.includes(`${path.sep}app${path.sep}`))
		.filter(file => /HouseBuilder|\.addBox\(|\b(Box|Cylinder|Sphere|Cone|Capsule|Lathe|Extrude|Torus)(Buffer)?Geometry\b/.test(fs.readFileSync(file, 'utf8')))
		.map(file => path.relative(Source, file));

	expect(builders.filter(file => !BuiltInCode[file])).toEqual([]);
	// an exception that is no longer needed goes away
	expect(Object.keys(BuiltInCode).filter(file => !builders.includes(file))).toEqual([]);
});

it('paints no new pictures in code', () => {
	const exceptions: Record<string, string> = {
		'app/world/interiors/loadFurniture.ts': 'one plain color, the middle of the picture in the file',
		'app/three/train/surfaces.ts': 'one plain color until the file has come (#1282)',
		'app/three/train/fittings.ts': 'words only: the names of the stations on a board (#1328)',
		'app/three/BuiltUpLand.ts': 'not a picture: where the houses and roads are',
		'app/world/play/BoothPanel.ts': 'not a picture: the board of a game, drawn from its rules (#1194)',
		'app/world/guess/GuessMap.ts': 'not a picture: the map of the quiz, drawn from the town borders'
	};
	const painters = code.filter(file => /\bfillStyle\b|\bstrokeStyle\b|CanvasTexture/.test(fs.readFileSync(file, 'utf8')))
		.map(file => path.relative(Source, file)).filter(file => file.startsWith('app') && !file.startsWith('app/ui'));

	expect(painters.filter(file => !exceptions[file])).toEqual([]);
	expect(Object.keys(exceptions).filter(file => !painters.includes(file))).toEqual([]);
});

it('every model has a line in the route list, so it can be swapped on R2 (#348)', () => {
		const listed = new Set(Object.values(read(path.join(Resources, 'modelSlots.json')).models));
		const used: string[] = [
			...Object.values<any>(read(path.join(Resources, 'models.json')).models).map(model => model.path),
			...Object.values<any>(read(path.join(Resources, 'houseParts.json'))).map(part => part.path),
			...Object.keys(read(path.join(Resources, 'libraryFiles.json')))
		].filter(file => /\.(glb|bin)$/.test(file) && !/_(mid|far)\.glb$/.test(file));

		expect(used.filter(file => !listed.has(file))).toEqual([]);
	});

it('knows the same code names as the config (#348, #679)', () => {
	const slots = read(path.join(Resources, 'modelSlots.json'));
	const names = Object.keys(slots.models);
	const {models: routes, notWired, assets} = read(path.join(Resources, 'config.json'));
	const codes = Object.keys(routes);

	// a code only the game knows cannot be swapped in the config
	expect(names.filter(name => !codes.includes(name))).toEqual([]);
	// one only the config knows does nothing: fine while it is marked as not wired yet
	expect(codes.filter(code => !names.includes(code) && !notWired.includes(code))).toEqual([]);
	expect(notWired.filter((code: string) => !codes.includes(code))).toEqual([]);
	expect(slots.notWired).toEqual(notWired);
	// house parts are all loaded, also one no house has yet, so they do not count
	expect(notWired.filter((code: string) => files[slots.models[code]])).toEqual([]);
	expect(Object.keys(read(path.join(Resources, 'assetSlots.json')).assets).filter(code => !assets[code])).toEqual([]);
});

it('can swap every mid and far copy along with its model (#348)', () => {
	const listed = new Set(Object.values(read(path.join(Resources, 'modelSlots.json')).models));
	const copies = Object.keys(files).filter(file => /_(mid|far)\.glb$/.test(file));

	expect(copies.length).toBeGreaterThan(50);
	expect(copies.filter(file => !listed.has(file) && !listed.has(file.replace(/_(mid|far)\.glb$/, '.glb')))).toEqual([]);
});

it('has a line in the asset list for every texture, picture and data file, so it can be swapped on R2 (#467)', () => {
	const listed = new Set(Object.values(read(path.join(Resources, 'assetSlots.json')).assets));
	const used = [
		...Object.values(textures),
		...Object.values<any>(models.images).map(image => image.path),
		...Object.keys(files).filter(file => !/\.(glb|bin|wav)$/.test(file))
	];

	expect(used.filter(file => !listed.has(file))).toEqual([]);
});
