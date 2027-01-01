import * as fs from "fs";
import * as path from "path";
import * as houseParts from "~/resources/houseParts.json";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import {createShadowBox, getShadowPlace} from "~/app/objects/models/shadowBox";
import {buildFitting, PartsOf} from "~/app/world/fittings/fittingModels";
import {FittingKind, FittingKinds, isOnRoof, RoomSizes, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";

jest.mock('~/app/world/ModelLibrary', () => ({default: {}}));

const Parts = ((houseParts as any).default ?? houseParts) as Record<string, {local: string}>;
const readPart = (name: string): GLBGeometry => {
	const file = fs.readFileSync(path.join(__dirname, '../../../resources', Parts[name].local));

	return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
};
const build = (kind: FittingKind): ReturnType<typeof buildFitting> => buildFitting(PartsOf[kind], PartsOf[kind].map(readPart));

test('every one of them stands on the wall, not in it', () => {
	for (const kind of FittingKinds.filter(name => !isOnRoof(name))) {
		const {min, max} = build(kind).boundingBox;

		expect([kind, min.z > -0.01, max.z > 0.1, max.z < 0.8]).toEqual([kind, true, true, true]);
	}
});

test('the windows are as large as the rules take them to be', () => {
	for (const [kind, [width, height]] of Object.entries(WindowSizes)) {
		const {min, max} = build(kind as FittingKind).boundingBox;

		expect(max.x - min.x).toBeCloseTo(width, 1);
		expect(min.y).toBeCloseTo(0, 1);
		expect(max.y).toBeCloseTo(height, 1);
	}
});

test('the rooms are no larger than the roof was asked for, around their middle and with their foot on it', () => {
	for (const [kind, {width, depth}] of Object.entries(RoomSizes)) {
		const {min, max} = build(kind as FittingKind).boundingBox;

		expect(Math.max(-min.x, max.x) * 2).toBeLessThan(width + 0.01);
		expect(Math.max(-min.z, max.z) * 2).toBeLessThan(depth + 0.01);
		expect(Math.min(max.x - min.x - width, max.z - min.z - depth)).toBeGreaterThan(-0.15);
		expect(min.y).toBeCloseTo(0, 1);
	}
});

test('nothing of a window faces the room behind it', () => {
	const {normal, indices} = build('windowWide');

	expect(indices.length).toBeGreaterThan(300);

	for (let i = 0; i < indices.length; i += 3) {
		expect([0, 1, 2].some(k => normal[indices[i + k] * 3 + 2] > -0.9)).toBe(true);
	}
});

test('the cube that throws the shadow is where the thing is, and inside of it', () => {
	const {boundingBox: {min, max}} = build('coolerBox');
	const cube = createShadowBox();

	for (const turn of [0, 1, 2.5]) {
		const [x, y, z, scale, angle, wide, high, deep] = getShadowPlace({min, max} as any, [10, 20, 30, 1.1, turn, 1.5, 1, 1]);
		const [c, s] = [Math.cos(turn), Math.sin(turn)];

		expect(angle).toBe(turn);
		expect(Math.max(wide, high, deep)).toBe(1);

		for (let i = 0; i < cube.position.length; i += 3) {
			const [px, py, pz] = [wide, high, deep].map((v, k) => cube.position[i + k] * v * scale);
			// from where the cooler is, turned back and as large as the model
			const [dx, dz] = [x + c * px + s * pz - 10, z + c * pz - s * px - 30];
			const [ax, ay, az] = [(c * dx - s * dz) / 1.65, (y + py - 20) / 1.1, (s * dx + c * dz) / 1.1];

			expect([ax > min.x, ax < max.x, ay > min.y, ay < max.y, az > min.z, az < max.z]).toEqual(Array(6).fill(true));
			expect(Math.min(ax - min.x, max.x - ax, az - min.z, max.z - az)).toBeLessThan(0.05);
		}
	}
});

test('the faces of that cube look outwards', () => {
	const {position, normal, indices} = createShadowBox();

	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [0, 1, 2].map(k => [...position.subarray(indices[i + k] * 3, indices[i + k] * 3 + 3)]);
		const [u, v] = [b, c].map(p => p.map((value, k) => value - a[k]));
		const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

		expect(out.reduce((sum, value, k) => sum + value * normal[indices[i] * 3 + k], 0)).toBeGreaterThan(0);
	}
});
