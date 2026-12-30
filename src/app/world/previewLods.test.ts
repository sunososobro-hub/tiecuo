import {previewLevels, previewLodsEnabled} from './previewLods';
import ModelLibrary from './ModelLibrary';
import ModelManager, {ModelSourceBuffers} from '../objects/models/ModelManager';

jest.mock('./ModelLibrary', () => ({__esModule: true, default: {hasModelLevel: jest.fn()}}));
jest.mock('../objects/models/ModelManager', () => ({__esModule: true, default: {loadModel: jest.fn()}}));

const model = (n: number): ModelSourceBuffers => ({
	position: new Float32Array(n * 3), indices: new Uint32Array(n * 3), normal: null, uv: null, boundingBox: null
});

test('preview selection cannot be enabled on the production or dev hostname', () => {
	for (const hostname of ['tiecuo.pages.dev', 'dev.tiecuo.pages.dev', 'tin.jovenven.com']) {
		expect(previewLodsEnabled({hostname, search: '?a4lod=1'})).toBe(false);
	}

	expect(previewLodsEnabled({hostname: '127.0.0.1', search: '?a4lod=1'})).toBe(true);
	expect(previewLodsEnabled({hostname: '127.0.0.1', search: ''})).toBe(false);
});

test('only real, strictly lighter levels are enabled and their ranges do not overlap', async () => {
	(ModelLibrary.hasModelLevel as jest.Mock).mockResolvedValue(true);
	(ModelManager.loadModel as jest.Mock).mockImplementation((_, level) => Promise.resolve(model(level === 'mid' ? 9 : 5)));
	const levels = await previewLevels('trafficLight', model(12));

	expect(levels.map(item => item.config.range)).toEqual([[0, 80], [80, 240], [240, 700]]);
	expect(levels.every(item => item.config.source === 'trafficLight')).toBe(true);

	// The loader fell back to the near model for mid.
	(ModelManager.loadModel as jest.Mock).mockImplementation((_, level) => Promise.resolve(model(level === 'mid' ? 12 : 5)));
	expect((await previewLevels('trafficLight', model(12))).map(item => item.config.range)).toEqual([[0, 240], [240, 700]]);
	(ModelLibrary.hasModelLevel as jest.Mock).mockResolvedValue(false);
	expect(await previewLevels('trafficLight', model(12))).toEqual([]);
	expect(await previewLevels('scooter0', model(12))).toEqual([]);
});
