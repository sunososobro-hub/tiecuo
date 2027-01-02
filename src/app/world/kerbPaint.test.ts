import * as config from "~/resources/config.json";

jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import hasKerbPaint from "~/app/world/kerbPaint";
import * as fs from 'fs';
import * as path from 'path';

test('the address switches the mapped lines, else config.json does', () => {
	const {mapped} = (<{default: typeof config}><unknown>config).default.kerbPaint;

	expect(hasKerbPaint('')).toBe(mapped);
	expect(hasKerbPaint('?nostats=1')).toBe(mapped);
	expect(hasKerbPaint('?kerbpaint=0')).toBe(false);
	expect(hasKerbPaint('?kerbpaint=1')).toBe(true);
});

test('the source of the lines is named where a player finds it', () => {
	const page = fs.readFileSync(path.join(__dirname, '../../licenses.html'), 'utf8');

	expect(page).toContain('https://data.gov.tw/dataset/128231');
	expect(page).toContain('臺北市交通管制工程處');
});
