import * as fs from 'fs';
import readPerson, {join, paint, pickDyes, Stuff} from "./readPerson";
import {Heroes, Neighbours} from "./characters";
import createNeighbour from "./neighbour";

const files: Record<string, string> = JSON.parse(fs.readFileSync('src/resources/libraryFiles.json', 'utf8'));
const open = (path: string): ArrayBuffer => {
	const {buffer, byteOffset, byteLength} = fs.readFileSync(`src/resources${files[path]}`);

	return buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
};

const Names = ['Root', 'Chest', 'Head', 'Thigh.L', 'Shin.L', 'Foot.L', 'UpperArm.L', 'Forearm.L', 'Grip.L', 'Thigh.R', 'Shin.R', 'Foot.R', 'UpperArm.R', 'Forearm.R', 'Grip.R'];

test.each([...Heroes, ...Neighbours].map(({path}) => path))('%s fits the motions and is lighter from afar', path => {
	const {levels, bones, pictures, parts, height, dyes} = readPerson(open(path));

	expect(bones.map(({name}) => name)).toEqual(Names);
	expect(pictures.length).toBe(3);
	expect(levels.length).toBe(3);

	for (const {position, joints, weights, uv, color, indices} of levels) {
		const points = position.length / 3;
		const tallest = position.reduce((most, y, i) => i % 3 === 1 ? Math.max(most, y) : most, 0);

		expect([joints.length, weights.length, uv.length * 2, color.length / 3 * 4]).toEqual([points * 4, points * 4, points * 4, points * 4]);
		expect(indices.reduce((most, i) => Math.max(most, i), 0)).toBe(points - 1);
		expect(tallest).toBeGreaterThan(height * 0.98);
		expect(tallest).toBeLessThan(height * 1.06);
	}

	expect(levels[1].indices.length).toBeLessThan(levels[0].indices.length / 2);
	expect(levels[2].indices.length).toBeLessThan(levels[1].indices.length / 2);

	// every piece that can be dyed is there at every distance
	for (const name of Object.keys(dyes)) {
		expect(parts.every(part => part[name][1] > part[name][0])).toBe(true);
	}
});

test('skin, cloth and hair are told apart at every distance, also after a mask and sleeves are put on', () => {
	const person = readPerson(open(Neighbours[0].path));
	const {farther, mesh} = createNeighbour({person, bitmaps: []}, null, Neighbours[0], 3).dress('careful sleeved');

	person.levels.forEach(({stuff}, i) => {
		const of = (name: string): number[] => [...new Set(stuff.slice(...person.parts[i][name]))];

		expect(['head', 'hand', 'tee', 'jeans', 'hair', 'shoe'].map(of)).toEqual(
			[[Stuff.skin], [Stuff.skin], [Stuff.cloth], [Stuff.cloth], [Stuff.hair], [Stuff.plain]]
		);
	});

	for (const {stuff, position} of [mesh, ...farther]) {
		expect(stuff.length).toBe(position.length / 3);
		expect(stuff[stuff.length - 1]).toBe(Stuff.cloth);
	}
});

test('the same number always gives the same clothes, and only clothes are dyed', () => {
	const person = readPerson(open(Heroes[0].path));
	const [mesh] = person.levels;
	const [parts] = person.parts;
	const wear = (seed: number): Float32Array => paint(mesh, parts, pickDyes(person, seed)).color;
	const [from, to] = parts.hand;

	expect(wear(5)).toEqual(wear(5));
	expect(wear(5).slice(from * 3, to * 3)).toEqual(mesh.color.slice(from * 3, to * 3));
	expect([1, 2, 3, 4].some(seed => wear(seed).some((c, i) => c !== mesh.color[i]))).toBe(true);
});

test('neighbours put a mask and long sleeves over the same body', () => {
	const person = readPerson(open(Neighbours[0].path));
	const neighbour = createNeighbour({person, bitmaps: []}, null, Neighbours[0], 3);
	const [plain, masked, sleeved] = ['plain', 'careful', 'careful sleeved'].map(clothes => neighbour.dress(clothes).mesh);
	const points = (mesh: PartmoorPerson['mesh']): number => mesh.position.length / 3;

	expect(points(masked)).toBe(points(plain) + points(person.extras.mask));
	expect(points(sleeved)).toBe(points(masked) + points(person.extras.sleeves));
	expect(sleeved.indices.reduce((most, i) => Math.max(most, i), 0)).toBe(points(sleeved) - 1);
	expect(neighbour.dress('plain').farther.length).toBe(2);
});

test('joining keeps the triangles of each on their own points', () => {
	const one = {
		position: new Float32Array(9), normal: new Float32Array(9), uv: new Float32Array(6), color: new Float32Array(9),
		joints: new Uint8Array(12), weights: new Uint8Array(12), indices: new Uint32Array([0, 1, 2])
	};

	expect(Array.from(join([one, one]).indices)).toEqual([0, 1, 2, 3, 4, 5]);
});

test('blood of its own lies on the dead alone, and only where there are pictures of it (#984)', () => {
	const person = readPerson(open(Neighbours[0].path));
	const [picture, relief, surface, dead, wetRelief, wetSurface] = 'abcdef'.split('') as unknown as ImageBitmap[];
	const bitmaps = [picture, relief, surface];
	const wet = createNeighbour({person, bitmaps}, dead, Neighbours[0], 3, [wetRelief, wetSurface]);
	const dry = createNeighbour({person, bitmaps}, dead, Neighbours[0], 3);

	expect(wet.dress('dead 1')).toMatchObject({picture: dead, relief: wetRelief, surface: wetSurface});
	expect(wet.dress('plain')).toMatchObject({picture, relief, surface});
	expect(dry.dress('dead 1')).toMatchObject({picture: dead, relief, surface});
});
