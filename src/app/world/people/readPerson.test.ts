import * as fs from 'fs';
import readPerson, {dye} from "./readPerson";
import {Heroes} from "./characters";

const files: Record<string, string> = JSON.parse(fs.readFileSync('src/resources/libraryFiles.json', 'utf8'));
const open = (path: string): ArrayBuffer => {
	const {buffer, byteOffset, byteLength} = fs.readFileSync(`src/resources${files[path]}`);

	return buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
};

const Names = ['Root', 'Chest', 'Head', 'Thigh.L', 'Shin.L', 'Foot.L', 'UpperArm.L', 'Forearm.L', 'Grip.L', 'Thigh.R', 'Shin.R', 'Foot.R', 'UpperArm.R', 'Forearm.R', 'Grip.R'];

test.each(Heroes.map(({path}) => path))('%s fits the motions and is lighter from afar', path => {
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

test('the same number always gives the same clothes, and only clothes are dyed', () => {
	const person = readPerson(open(Heroes[0].path));
	const [from, to] = person.parts[0].hand;

	expect(dye(person, 5)[0]).toEqual(dye(person, 5)[0]);
	expect(dye(person, 5)[0].slice(from * 3, to * 3)).toEqual(person.levels[0].color.slice(from * 3, to * 3));
	expect([1, 2, 3, 4].some(seed => dye(person, seed)[0].some((c, i) => c !== person.levels[0].color[i]))).toBe(true);
});
