import {describe, expect, it} from '@jest/globals';
import getPathParamsFromTags from "./osm/helpers/getPathParamsFromTags";
import getPathParams from "./vector-tile/helpers/getPathParams";

// Both path tables, locked before they were merged into one (#1041): every highway class against every surface.

const surfaceMaterials: [string, string][] = [
	['asphalt', 'asphalt'], ['unpaved', 'dirt'], ['paved', 'asphalt'], ['ground', 'dirt'], ['concrete', 'concrete'],
	['paving_stones', 'cobblestone'], ['gravel', 'dirt'], ['dirt', 'dirt'], ['grass', 'dirt'], ['compacted', 'dirt'],
	['sand', 'sand'], ['sett', 'cobblestone'], ['fine_gravel', 'dirt'], ['wood', 'wood'],
	['cobblestone', 'cobblestone'], ['earth', 'dirt'], ['pebblestone', 'cobblestone']
];

type Row = {
	highway: string;
	type: string;
	material: string;
	lanes: number;
	onewayLanes?: number;
	// Vector tiles and Overpass tags do not always agree on the width
	width?: number;
	osmWidth?: number;
	marked: boolean;
};

const road = (highway: string, lanes: number, extra: Partial<Row> = {}): Row =>
	({highway, type: 'roadway', material: 'asphalt', lanes, marked: true, ...extra});
const way = (highway: string, type: string, extra: Partial<Row> = {}): Row =>
	({highway, type, material: 'dirt', lanes: 1, marked: true, ...extra});

const rows: Row[] = [
	road('residential', 2),
	road('service', 2, {marked: false}),
	road('track', 1, {material: 'dirt', marked: false}),
	road('unclassified', 2),
	road('tertiary', 2, {onewayLanes: 2}),
	road('secondary', 2, {onewayLanes: 2}),
	road('primary', 2, {onewayLanes: 2}),
	road('living_street', 2, {marked: false}),
	road('trunk', 2, {onewayLanes: 2}),
	road('motorway', 2, {onewayLanes: 2}),
	road('motorway_link', 1),
	road('trunk_link', 1),
	road('primary_link', 1),
	road('secondary_link', 1),
	road('tertiary_link', 1),
	road('busway', 1),
	road('raceway', 1, {width: 6, osmWidth: 6, marked: false}),
	way('footway', 'footway'),
	way('path', 'footway'),
	way('steps', 'footway'),
	way('pedestrian', 'footway', {width: 8}),
	way('cycleway', 'cycleway')
];

const surfaces = (row: Row): [string | undefined, string][] => [
	...surfaceMaterials,
	[undefined, row.material],
	['', row.material],
	['no_such_surface', row.material]
];

const tagsWith = (key: string, highway: string, surface: string | undefined): Record<string, string> =>
	surface === undefined ? {[key]: highway} : {[key]: highway, surface};

describe('path params from vector tiles', () => {
	it.each(rows)('$highway', (row) => {
		for (const [surface, material] of surfaces(row)) {
			expect(getPathParams(tagsWith('pathType', row.highway, surface))).toStrictEqual({
				type: row.type,
				material,
				defaultLanes: row.lanes,
				defaultOnewayLanes: row.onewayLanes,
				defaultWidth: row.width,
				defaultIsMarked: row.marked
			});
		}
	});

	it('returns null for a class it does not draw', () => {
		expect(getPathParams({pathType: 'no_such_highway', surface: 'asphalt'})).toBeNull();
		expect(getPathParams({surface: 'asphalt'})).toBeNull();
	});
});

describe('path params from Overpass tags', () => {
	it.each(rows)('$highway', (row) => {
		for (const [surface, material] of surfaces(row)) {
			expect(getPathParamsFromTags(tagsWith('highway', row.highway, surface))).toStrictEqual({
				type: row.type,
				material,
				defaultLanes: row.lanes,
				defaultWidth: row.osmWidth,
				defaultIsMarked: row.marked
			});
		}
	});

	it('returns null for a class it does not draw', () => {
		expect(getPathParamsFromTags({highway: 'no_such_highway', surface: 'asphalt'})).toBeNull();
		expect(getPathParamsFromTags({surface: 'asphalt'})).toBeNull();
	});
});
