import * as fs from "fs";
import * as path from "path";
import * as houseParts from "~/resources/houseParts.json";
import * as libraryFiles from "~/resources/libraryFiles.json";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import {createShadowBox, getShadowPlace} from "~/app/objects/models/shadowBox";
import {buildFitting, getShadowBounds, PartsOf} from "~/app/world/fittings/fittingModels";
import {FittingKind, FittingKinds, isOnRoof, RoomSizes, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import {BalconySize, PipeHeight, PipeRoom} from "~/lib/tile-processing/tile3d/wallAddons";
import {ManyColored, ShutterSize} from "~/lib/tile-processing/tile3d/wallShutters";

jest.mock('~/app/world/ModelLibrary', () => ({default: {}}));

const Parts = ((houseParts as any).default ?? houseParts) as Record<string, {local: string}>;
const Copies = ((libraryFiles as any).default ?? libraryFiles) as Record<string, string>;
const readPart = (name: string): GLBGeometry => {
	const file = fs.readFileSync(path.join(__dirname, '../../../resources', Parts[name]?.local ?? Copies[Object.keys(Copies).find(one => one.endsWith(`/${name}_mid.glb`))]));

	return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
};
const build = (kind: FittingKind): ReturnType<typeof buildFitting> => buildFitting(PartsOf[kind], PartsOf[kind].map(readPart));

test('every one of them stands on the wall, not in it', () => {
	for (const kind of FittingKinds.filter(name => !isOnRoof(name))) {
		const {min, max} = build(kind).boundingBox;

		// The box of a shutter reaches back into the wall, 4 cm behind the painted one it stands on
		expect([kind, min.z > (kind === 'shutter' ? -0.065 : -0.01), max.z > 0.1, max.z < (kind === 'balcony' ? 1.3 : 0.8)]).toEqual([kind, true, true, true]);
	}
});

test('the windows are as large as the rules take them to be', () => {
	for (const [kind, [width, height]] of Object.entries(WindowSizes)) {
		const [name] = PartsOf[kind as FittingKind];
		const {min, max} = buildFitting([name], [readPart(name)]).boundingBox;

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

test('the frame around a window touches the wall and comes out further than the window', () => {
	const [window, trim] = ['window_wide', 'window_trim_wide'].map(name => buildFitting([name], [readPart(name)]));

	expect(trim.boundingBox.min.z).toBe(0);
	expect(trim.boundingBox.max.z).toBeGreaterThan(window.boundingBox.max.z);
	expect(trim.boundingBox.max.x).toBeGreaterThan(window.boundingBox.max.x);
});

test('a balcony and a pipe are as large as the rules take them to be', () => {
	const [balcony, pipe] = [build('balcony').boundingBox, build('pipe').boundingBox];

	expect(balcony.max.x).toBeCloseTo(BalconySize.half, 2);
	expect(balcony.max.y).toBeLessThanOrEqual(BalconySize.top);
	expect(balcony.min.y).toBeGreaterThanOrEqual(BalconySize.bottom);
	expect(balcony.max.z).toBeLessThanOrEqual(BalconySize.out);
	expect([pipe.min.y, pipe.max.y].map(y => Math.abs(y / PipeHeight)).map(y => Math.round(y * 100) / 100)).toEqual([0, 1]);
	expect(pipe.min.x).toBeGreaterThan(-PipeRoom.left);
	expect(pipe.max.x).toBeLessThan(PipeRoom.right);
	// its shadow is that of the low wall and the floor
	expect(getShadowBounds('balcony', balcony).max.y).toBeLessThan(1.1);
});

test('a shutter is as large as the rules take it to be, in front of the painted one, its ribs all as high', () => {
	const {position, normal, uv, color, indices, boundingBox: {min, max}} = build('shutter');
	const ribs = new Set<number>();
	const isPainted = (corner: number): boolean => uv[corner * 2] > ManyColored / 2;

	expect([min.x, min.y, max.y].map(v => Math.round(v * 100) / 100)).toEqual([-ShutterSize.half, 0, Math.round(ShutterSize.height * 100) / 100]);
	expect([normal.length, color.length, uv.length * 1.5]).toEqual([position.length, position.length, position.length]);

	for (let i = 0; i < position.length / 3; i++) {
		const [x, y, z] = position.subarray(i * 3, i * 3 + 3);

		// The switch beside it is on the wall
		expect(Math.abs(x) < ShutterSize.half + 0.01 || z < 0.02).toBe(true);

		if (isPainted(i) && Math.abs(x) < 1.7 && y < 3) {
			expect(z).toBeGreaterThan(0.015);
			ribs.add(Math.round(y * 100) / 100);
		}
	}

	expect(ribs.size).toBeGreaterThan(50);

	// Slats of 8 cm and the 1.6 cm between two of them, from the foot to the box: none drawn longer, none twice
	const slats = new Map<string, number>();

	for (let i = 0; i < indices.length; i += 3) {
		const corners = [0, 1, 2].map(k => indices[i + k]);

		if (corners.every(corner => isPainted(corner) && position[corner * 3 + 2] < 0.05)) {
			const heights = corners.map(corner => position[corner * 3 + 1]);
			const [low, high] = [Math.min(...heights), Math.max(...heights)];

			expect(high - low).toBeLessThan(0.085);
			slats.set(low.toFixed(2), (slats.get(low.toFixed(2)) ?? 0) + 1);
		}
	}

	expect(slats.size).toBeGreaterThan(60);
	// The lowest ones are made of more triangles, for their rust
	expect(Math.max(...[...slats].filter(([low]) => +low > 0.5).map(([, count]) => count))).toBe(8);

	// From the street nothing is seen between the curtain and its box: rays at every few centimeters meet something painted
	for (let y = 0.15; y < 3.25; y += 0.031) {
		for (const x of [-1.5, 0.3, 1.7]) {
			let isCovered = false;

			for (let i = 0; i < indices.length && !isCovered; i += 3) {
				const [a, b, c] = [0, 1, 2].map(k => position.subarray(indices[i + k] * 3, indices[i + k] * 3 + 2));
				const sides = [[a, b], [b, c], [c, a]].map(([p, q]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]));

				isCovered = normal[indices[i] * 3 + 2] > 0 && sides.every(side => side >= -1e-6);
			}

			expect([x, y, isCovered]).toEqual([x, y, true]);
		}
	}
});
