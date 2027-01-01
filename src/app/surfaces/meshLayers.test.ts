import {extrudedLayerNames, projectedLayerNames} from "./meshLayers";

const layers = (count: number): string[] => Array.from({length: count}, (_, i) => `l${i}`);

describe('meshLayers', () => {
	it('takes four layers for a building texture', () => {
		expect(extrudedLayerNames(layers(12), new Uint8Array([2, 0, 2]))).toEqual(['l8', 'l9', 'l10', 'l11', 'l0', 'l1', 'l2', 'l3']);
	});

	it('takes three layers for a ground texture, none for water and the shore', () => {
		expect(projectedLayerNames(layers(123), new Uint8Array([0, 255, 3]))).toEqual(['l6', 'l7', 'l8']);
	});

	it('takes the gravel and the unpainted road along with a painted road', () => {
		const names = projectedLayerNames(layers(123), new Uint8Array([15]));

		expect(names).toEqual(['l42', 'l43', 'l44', 'l96', 'l97', 'l98', 'l45', 'l46', 'l47']);
	});
});
