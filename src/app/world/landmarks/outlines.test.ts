import {createHash} from "crypto";
import * as fs from "fs";
import * as path from "path";
import {Landmarks} from "~/app/world/landmarks/list";
import {createSite, getName, getSites, Outlines} from "~/app/world/landmarks/outlines";
import {isOnSite} from "~/app/world/landmarks/site";
import {LineLandmarks, setLineLandmarks} from "~/lib/scenery/landmarks";

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('../../../resources/config.json')}));

const Resources = path.join(__dirname, '../../../resources');
// bridges have none
setLineLandmarks(require('~/resources/landmarks/index.json'));

const standing = LineLandmarks.filter(({decks}) => !decks);

it('has the outline of every landmark, from the model there is now (node tools/landmark-outlines.mjs)', () => {
	const files = [
		...Landmarks.map(({files: {near}}) => [getName(near), near]), ...standing.map(({name}) => [name, `landmarks/${name}.bin.gz`])
	];

	const models = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../tools/landmark-outlines.json'), 'utf8'));

	expect(Object.keys(Outlines).sort()).toEqual(files.map(([name]) => name).sort());

	for (const [name, file] of files) {
		expect([name, createHash('sha256').update(fs.readFileSync(path.join(Resources, file))).digest('hex')]).toEqual([name, models[name]]);
	}
});

it('has those that are drawn: the four need their key, the others `?landmarks=0` to be away', () => {
	expect(getSites('')).toHaveLength(standing.length);
	expect(getSites('?landmarks=0')).toHaveLength(0);
	(globalThis as {LANDMARK_KEY?: string}).LANDMARK_KEY = 'key';

	try {
		expect(getSites('')).toHaveLength(Landmarks.length + standing.length);
	} finally {
		delete (globalThis as {LANDMARK_KEY?: string}).LANDMARK_KEY;
	}
});

it('knows the tower and the podium of 101 from the streets around them', () => {
	const {center} = Landmarks[0];
	const site = createSite('taipei_101', center.lat, center.lon);
	const scale = 1 / Math.cos(center.lat * Math.PI / 180);
	// meters north and east of the spire
	const isOn = (north: number, east: number): boolean => isOnSite(site, site.x + north * scale, site.z + east * scale);

	expect(isOn(0, 0)).toBe(true);
	// where the list of places had it
	expect(isOn(14.7, -31.2)).toBe(true);
	expect(isOn(90, -90)).toBe(true);
	// the open corner northeast, between the tower and the podium
	expect(isOn(60, 10)).toBe(false);
	expect(isOn(0, 50)).toBe(false);
	expect(isOn(-50, 0)).toBe(false);
});
