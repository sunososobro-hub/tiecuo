import * as fs from "fs";
import * as path from "path";
import {bakePoses, Joints, packPart, Poses, readFish} from "./gardenLife";
import readCharacter from "~/app/world/people/readCharacter";
import {isOldSeaLife, SnorkelConfig} from "~/lib/scenery/snorkel";

jest.mock("~/app/world/ModelLibrary", () => ({}));

const makePage = require('../../../abyssal-garden/bridge/page');

const Resources = path.join(__dirname, '../../resources');
const open = (file: string): ArrayBuffer => {
	const data = fs.readFileSync(path.join(Resources, file));

	return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};
const {life, enter} = SnorkelConfig.garden;
const {models} = JSON.parse(fs.readFileSync(path.join(Resources, 'models.json'), 'utf8'));
const files = JSON.parse(fs.readFileSync(path.join(Resources, 'libraryFiles.json'), 'utf8'));
const near = (name: string): ArrayBuffer => open(models[name].local);
const far = (name: string): ArrayBuffer => open(files[models[name].path.replace('.glb', '_far.glb')]);

describe('the fish and turtles of the library in the garden (#1314)', () => {
	it.each(life.fish)('$model is a fish with the nose to +z, one unit long, in a fine and a simple shape', ({model}) => {
		const [fine, simple] = [near(model), far(model)].map(readFish);

		// what there are thousands of has to be cheap
		expect(fine.part.indices.length / 3).toBeLessThan(500);
		expect(simple.part.indices.length / 3).toBeLessThan(130);
		// they change into each other
		expect(Math.abs(simple.length / fine.length - 1)).toBeLessThan(0.06);

		for (const {length, part: {vertices, indices}} of [fine, simple]) {
			const view = new DataView(vertices);
			const at = (i: number, k: number): number => view.getFloat32(i * 28 + k * 4, true);
			const points = Array.from({length: vertices.byteLength / 28}, (_, i) => i);
			const z = points.map(i => at(i, 2));

			expect(length).toBeGreaterThan(0.1);
			expect(length).toBeLessThan(0.5);
			expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(1, 4);
			expect(Math.max(...indices)).toBeLessThan(points.length);
			// thin from side to side
			expect(Math.max(...points.map(i => Math.abs(at(i, 0))))).toBeLessThan(0.3);
		}
	});

	it('bends the turtle with the same bones in both shapes, and its stroke closes', () => {
		const [fine, simple] = [near(life.turtle), far(life.turtle)];
		const {poses, seconds} = bakePoses(fine, 'swim');
		const {mesh, bones} = readCharacter(fine);

		expect(readCharacter(simple).bones.map(({name}) => name)).toEqual(bones.map(({name}) => name));
		expect(poses.length).toBe(Poses * Joints * 12);
		expect(seconds).toBe(4);

		/** Where a point is at a moment, as vsTurtle has it */
		const put = (moment: number, i: number): number[] => [0, 1, 2].map(row => [0, 1, 2, 3].reduce((sum, k) => {
			const o = ((moment * Joints + mesh.joints[i * 4 + k]) * 3 + row) * 4;
			const [x, y, z] = mesh.position.slice(i * 3, i * 3 + 3);

			return sum + (poses[o] * x + poses[o + 1] * y + poses[o + 2] * z + poses[o + 3]) * mesh.weights[i * 4 + k] / 255;
		}, 0));
		let widest = 0;
		let mostInOneStep = 0;

		for (let i = 0; i < mesh.position.length / 3; i += 7) {
			for (let moment = 0; moment < Poses; moment++) {
				const [a, b] = [put(moment, i), put((moment + 1) % Poses, i)];

				widest = Math.max(widest, ...a.map(Math.abs));
				mostInOneStep = Math.max(mostInOneStep, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
			}
		}

		// it stays as big as it is, moves, and nothing jumps, not from the last moment to the first either
		expect(widest).toBeLessThan(1);
		expect(mostInOneStep).toBeGreaterThan(0.01);
		expect(mostInOneStep).toBeLessThan(0.15);
	});

	it('refuses a file without the motion, so that the next copy is tried', () => {
		expect(() => bakePoses(near(life.turtle), 'fly')).toThrow();
		expect(() => readCharacter(near('bench'))).toThrow();
	});

	it('packs a point as the shader reads it', () => {
		const {vertices} = packPart({
			position: new Float32Array([1, 2, 3]), normal: new Float32Array([0, -1, 0]), color: new Float32Array([1, 0.5, 0]),
			uv: new Float32Array([0.25, 0.75]), indices: new Uint32Array([0, 0, 0])
		}, {bytes: new Uint8Array(1), type: 'image/webp'}, 2, {joints: new Uint8Array([1, 2, 3, 4]), weights: new Uint8Array([255, 0, 0, 0])});
		const view = new DataView(vertices);

		expect([0, 4, 8, 20, 24].map(at => view.getFloat32(at, true))).toEqual([2, 4, 6, 0.25, 0.75]);
		expect([12, 13, 14].map(at => view.getInt8(at))).toEqual([0, -127, 0]);
		expect([16, 17, 18, 28, 29, 30, 31, 32, 33].map(at => view.getUint8(at))).toEqual([255, 128, 0, 1, 2, 3, 4, 255, 0]);
	});

	it('has a turtle before whoever comes in, for the first seconds', () => {
		const [ex, ey, ez, tx, ty, tz] = enter;
		const ahead = [tx - ex, ty - ey, tz - ez];
		const way = Math.hypot(...ahead);

		for (let t = 0; t <= 8; t++) {
			const shown = life.turtles.filter(([x, y, z, radius, start, speed, , phase, rise]) => {
				const ta = t * speed + start;
				const to = [x + radius * Math.cos(ta) - ex, y + rise * Math.sin(2 * ta + phase) - ey, z + radius * 0.75 * Math.sin(ta) - ez];
				const away = Math.hypot(...to);

				// within 25 degrees of the middle of the picture
				return away > 3 && away < 14 && to.reduce((sum, v, i) => sum + v * ahead[i], 0) / away / way > 0.906;
			});

			expect(shown.length).toBeGreaterThan(0);
		}
	});

	it('is drawn in place of his fish, which stay in the page for when it is not there', () => {
		const page = makePage();

		expect(page).toContain('if (!drawLife(r)) { r.setPipeline(pFish);');
		expect(page).toContain('startLife();\nawait say(');
	});

	it('can be left out by the address, to compare it with what was there before', () => {
		expect(isOldSeaLife('?mode=relax&nostats=1&sealife=old')).toBe(true);
		expect(isOldSeaLife('?mode=relax&nostats=1')).toBe(false);
		expect(isOldSeaLife('?sealife=new')).toBe(false);
	});
});
