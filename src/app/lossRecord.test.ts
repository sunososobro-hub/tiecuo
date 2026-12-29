import {describeReason, Loss, LossRecord, readLoss} from "./lossRecord";

const MB = 1048576;
const createRenderer = (): any => ({
	info: {memory: {textures: 1, texturesSize: 10 * MB, geometries: 2, attributesSize: 3 * MB, indexAttributesSize: MB, total: 14 * MB}},
	backend: {built: 0, createRenderPipeline(): string {
		this.built++;

		return 'made';
	}}
});

beforeAll(() => {
	Object.assign(globalThis, {document: {visibilityState: 'visible'}});
});

test('a reason keeps who said it and the word the browser gives', () => {
	expect(describeReason({api: 'WebGPU', reason: 'unknown', message: 'gone'})).toBe('WebGPU unknown：gone');
	expect(describeReason({api: 'WebGL', reason: null, message: 'Unknown reason'})).toBe('WebGL：Unknown reason');
	expect(describeReason(new Error('broken'))).toBe('broken');
	expect(describeReason('WebGL')).toBe('WebGL');
	expect(describeReason(undefined)).toBe('undefined');
});

test('it tells what was played, how much was used and what came last', () => {
	const record = new LossRecord();
	const renderer = createRenderer();

	record.describe(() => ['當殭屍', '畫質低'], () => 'the long record');
	record.watch(renderer);
	record.play(1);
	renderer.info.memory.texturesSize = 300 * MB;
	renderer.info.memory.total = 304 * MB;
	record.play(3);
	// the shader is still built, by its owner and with what came with it
	expect(renderer.backend.createRenderPipeline({object: {name: 'car'}, material: {type: 'MeshStandardNodeMaterial'}}, null)).toBe('made');
	expect(renderer.backend.built).toBe(1);
	record.noteError({api: 'WebGPU', message: 'too large'});
	record.noteError({api: 'WebGPU', message: 'too large'});
	renderer.info.memory.texturesSize = 200 * MB;
	renderer.info.memory.total = 204 * MB;
	record.play(16);

	const {short, text} = record.close({api: 'WebGPU', reason: 'unknown', message: 'gone'});

	expect(short).toBe('第 16 秒｜當殭屍｜畫質低｜貼圖 1 張 200 MB、幾何 2 個 4 MB｜WebGPU unknown：gone');
	expect(text).toContain('最高：第 3 秒 貼圖 1 張 300 MB');
	expect(text).toContain('最後編的著色器：第 3 秒 car MeshStandardNodeMaterial\n');
	expect(text).toContain('之前的繪圖錯誤：第 3 秒 WebGPU：too large\n');
	expect(text).toContain('the long record');
	// what fails afterwards does not take its place
	expect(record.close('something else').short).toBe(short);
});

test('something that cannot be told does not hide the rest, and only a minute is kept', () => {
	const record = new LossRecord();

	record.describe(() => {
		throw new Error('no game yet');
	}, () => {
		throw new Error('no record');
	});
	expect(record.close('gone').short).toBe('第 0 秒｜gone');

	const long = new LossRecord();

	long.watch(createRenderer());

	for (let second = 0; second < 300; second++) {
		long.play(second);
	}

	expect(long.close('gone').text.match(/^第 \d+ 秒 貼圖/gm)).toHaveLength(12);
});

test('what is kept may be rubbish', () => {
	const read = (text: string): Loss | null => readLoss({getItem: () => text});

	expect(read(null)).toBeNull();
	expect(read('{')).toBeNull();
	expect(read('{"text":1}')).toBeNull();
	expect(read('{"at":1,"short":"a","text":"b"}')).toEqual({at: 1, short: 'a', text: 'b'});
});

it('names the card in a report even when no frame of a game has run (#826)', () => {
	const record = new LossRecord();

	record.watch({backend: {device: {adapterInfo: {vendor: 'apple'}}}});

	expect(record.facts().gpu).toBe('apple（WebGPU）');
});
