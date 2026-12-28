import '../../../partmoor/smooth/sendless.js';

const sendChangedAttributes = (backend: any): boolean => Partmoor.sendChangedAttributes(backend);
const sendChangedNumbers = (backend: any): boolean => Partmoor.sendChangedNumbers(backend);

test('a buffer is sent again only after needsUpdate', () => {
	const send = jest.fn();
	const backend = {updateAttribute: send, getBufferAttribute: (a: any): any => a.data ?? a};
	const buffer = {version: 1};
	const attribute = {data: buffer};

	expect(sendChangedAttributes(backend)).toBe(true);
	backend.updateAttribute(attribute);
	backend.updateAttribute(attribute);
	expect(send).toHaveBeenCalledTimes(1);

	buffer.version++;
	backend.updateAttribute(attribute);
	expect(send).toHaveBeenCalledTimes(2);
});

describe('numbers of the shaders', () => {
	const create = (): any => {
		const card = new Float32Array(8);
		const data = {buffer: card};
		const calls: number[] = [];
		const backend: any = {
			isWebGPUBackend: true,
			get: () => data,
			device: {queue: {writeBuffer: (to: Float32Array, at: number, from: Float32Array, start: number, count: number): void => {
				calls.push(count);
				to.set(from.subarray(start, start + count), at / 4);
			}}},
			updateBinding: ({buffer}: any): void => {
				calls.push(buffer.length);
				data.buffer.set(buffer);
			}
		};

		sendChangedNumbers(backend);

		return {backend, data, calls};
	};

	test('scattered changes go in one piece, and the card has all of them', () => {
		const {backend, data, calls} = create();
		const buffer = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
		const binding: any = {buffer, updateRanges: []};

		backend.updateBinding(binding);
		buffer[1] = 20;
		buffer[6] = 70;
		binding.updateRanges = [{start: 1, count: 1}, {start: 6, count: 1}];
		backend.updateBinding(binding);

		expect(calls).toEqual([8, 6]);
		expect(data.buffer).toEqual(buffer);
	});

	test('a table goes once, again when it changes and into a new buffer', () => {
		const {backend, data, calls} = create();
		const binding = {buffer: new Float32Array(8), updateRanges: [] as object[]};

		backend.updateBinding(binding);
		backend.updateBinding(binding);
		expect(calls).toHaveLength(1);

		binding.buffer[3] = 9;
		backend.updateBinding(binding);
		expect(data.buffer[3]).toBe(9);

		data.buffer = new Float32Array(8);
		backend.updateBinding(binding);
		expect(data.buffer[3]).toBe(9);
	});
});
