import BuiltUpLand from './BuiltUpLand';

jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
jest.mock('~/app/three/engineChoice', () => ({savesMemory: false}));

/** A canvas that only keeps what it was asked to do */
function createCanvases(): {made: {calls: string[]}[]} {
	const made: {calls: string[]}[] = [];

	(global as any).document = {
		createElement: (): object => {
			const calls: string[] = [];
			const context = new Proxy({} as any, {
				get: (_, name: string) => (...args: number[]): any => {
					calls.push(name === 'getImageData' ? `read ${args[2]}` : name);
					return {data: new Uint8ClampedArray(args[2] * args[3] * 4)};
				},
				set: () => true
			});

			made.push({calls});
			return {getContext: () => context};
		}
	};

	return {made};
}

const createTile = (triangles: number): any => ({
	x: 0, y: 0, forestRoom: null, terrainMaskMesh: {vertices: new Float32Array(triangles * 6)}
});

const count = (calls: string[], name: string): number => calls.filter(call => call === name).length;

describe('BuiltUpLand (#285)', () => {
	test('a big tile is drawn a part at a time, every triangle still once', () => {
		const {made} = createCanvases();
		const steps = [...new BuiltUpLand().add(createTile(1100))];

		// two parts of 512 triangles, then the rest and the reading of the whole picture
		expect(steps.length).toBe(3);
		expect(count(made[0].calls, 'read 1')).toBe(2);
		expect(count(made[0].calls, 'read 256')).toBe(1);
		expect(count(made[0].calls, 'closePath')).toBe(1100);
	});

	test('tiles drawn in turns do not share a canvas, and a free one is used again', () => {
		const {made} = createCanvases();
		const land = new BuiltUpLand();
		const first = land.add(createTile(600));
		const second = land.add(createTile(600));

		first.next();
		second.next();
		expect(made.length).toBe(2);
		expect(made.map(({calls}) => count(calls, 'closePath'))).toEqual([512, 512]);

		[...first];
		[...second];
		[...land.add(createTile(10))];
		expect(made.length).toBe(2);
	});
});
