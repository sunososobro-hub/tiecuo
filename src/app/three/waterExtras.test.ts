jest.mock('three/webgpu', () => ({}), {virtual: true});
jest.mock('three/tsl', () => ({uniform: (value: number): object => ({value})}), {virtual: true});
jest.mock('./engineChoice', () => ({isPhone: (): boolean => false}));

import {chooseExtras, getMirrorSteps, getWaterExtras, MirrorSteps, setWaterRenderer} from "./waterExtras";

describe('foam and mirrored banks of the water (#1121)', () => {
	test('a computer has both, a phone none', () => {
		expect(chooseExtras('', false)).toEqual({foam: true, mirror: true, rapids: true});
		expect(chooseExtras('', true)).toEqual({foam: false, mirror: false, rapids: false});
	});

	test('each can be asked for and taken away by itself', () => {
		expect(chooseExtras('?foam=0', false)).toEqual({foam: false, mirror: true, rapids: true});
		expect(chooseExtras('?mirror=0', false)).toEqual({foam: true, mirror: false, rapids: true});
		expect(chooseExtras('?rapids=0', false)).toEqual({foam: true, mirror: true, rapids: false});
		expect(chooseExtras('?foam=1', true)).toEqual({foam: true, mirror: false, rapids: false});
		expect(chooseExtras('?rapids=1', true)).toEqual({foam: false, mirror: false, rapids: true});
		expect(chooseExtras('?mirror=1', true)).toEqual({foam: false, mirror: true, rapids: false});
	});

	test('a lighter picture never looks farther, the lightest not at all', () => {
		expect(MirrorSteps).toEqual([...MirrorSteps].sort((a, b) => b - a));
		expect(getMirrorSteps(3, '')).toBe(0);
		expect(getMirrorSteps(9, '')).toBe(0);
	});

	test('asked for in the address it is seen at any quality', () => {
		expect(getMirrorSteps(3, '?mirror=1')).toBeGreaterThan(0);
		expect(getMirrorSteps(0, '?mirror=1')).toBe(MirrorSteps[0]);
	});

	test('all water shares one pair of copies', () => {
		const drawnBefore = jest.fn(() => ({depth: 'depth', behind: 'behind'}));
		const nodes = {drawnBefore} as any;

		(global as any).location = {search: ''};
		expect(getWaterExtras(nodes)).toEqual({input: {}, look: {}});
		setWaterRenderer({});
		expect(getWaterExtras(nodes).input).toEqual({depth: 'depth', behind: 'behind'});
		expect(getWaterExtras(nodes)).toBe(getWaterExtras(nodes));
		expect(drawnBefore).toHaveBeenCalledTimes(1);
	});
});
