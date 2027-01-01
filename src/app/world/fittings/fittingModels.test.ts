import * as fs from "fs";
import * as path from "path";
import * as houseParts from "~/resources/houseParts.json";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import {buildFitting, PartsOf} from "~/app/world/fittings/fittingModels";
import {FittingKind, FittingKinds, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";

jest.mock('~/app/world/ModelLibrary', () => ({default: {}}));

const Parts = ((houseParts as any).default ?? houseParts) as Record<string, {local: string}>;
const readPart = (name: string): GLBGeometry => {
	const file = fs.readFileSync(path.join(__dirname, '../../../resources', Parts[name].local));

	return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
};
const build = (kind: FittingKind): ReturnType<typeof buildFitting> => buildFitting(PartsOf[kind], PartsOf[kind].map(readPart));

test('every one of them stands on the wall, not in it', () => {
	for (const kind of FittingKinds.filter(name => !name.startsWith('tank'))) {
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

test('nothing of a window faces the room behind it', () => {
	const {normal, indices} = build('windowWide');

	expect(indices.length).toBeGreaterThan(300);

	for (let i = 0; i < indices.length; i += 3) {
		expect([0, 1, 2].some(k => normal[indices[i + k] * 3 + 2] > -0.9)).toBe(true);
	}
});
