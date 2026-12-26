import {describe, expect, it} from '@jest/globals';
import getPathLanes from "./getPathLanes";
import getPathParams from "./getPathParams";

const lanesOf = (tags: Record<string, string | number | boolean>): number => {
	const params = getPathParams(tags);
	const lanes = getPathLanes(tags, params.defaultLanes, params.defaultOnewayLanes);

	return lanes.forward + lanes.backward;
};

describe('lanes of a road without a lanes tag', () => {
	it('gives a one-way half of a main road two lanes', () => {
		expect(lanesOf({pathType: 'secondary', oneway: true})).toBe(2);
		expect(lanesOf({pathType: 'tertiary', oneway: true})).toBe(2);
	});

	it('leaves one-way lanes and slip roads at one', () => {
		expect(lanesOf({pathType: 'residential', oneway: true})).toBe(1);
		expect(lanesOf({pathType: 'primary_link', oneway: true})).toBe(1);
	});

	it('keeps the lanes tag', () => {
		expect(lanesOf({pathType: 'secondary', oneway: true, lanes: 3})).toBe(3);
	});
});
