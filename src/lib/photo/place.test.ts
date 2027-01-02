import * as fs from 'fs';
import {getPlaceName} from './place';
import {fovOf, PhotoConfig, shareOf} from './settings';
import {toDegrees} from '../scenery/island';
import {TrainConfig} from '../scenery/train';
import {SceneryStart} from '../scenery/start';

const places = [{name: '台北 101', lat: 25.0338, lon: 121.5645}];

test('a picture says where it was taken', () => {
	expect(getPlaceName(SceneryStart, false, true, places)).toBe('綠島');
	expect(getPlaceName({lat: 22.676, lon: 121.50}, false, true, places)).toBe('綠島');
	expect(getPlaceName(toDegrees(72.5, 108), false, true, places)).toBe('雲蓮島');
	// the map has that island in the scenery alone
	expect(getPlaceName(toDegrees(72.5, 108), false, false, places)).toBe('');
	expect(getPlaceName(TrainConfig.starts.guandu, true, false, places)).toBe('關渡站');
	expect(getPlaceName(TrainConfig.starts.guandu, false, false, places)).toBe('');
	expect(getPlaceName({lat: 25.034, lon: 121.565}, false, false, places)).toBe('台北 101');
	expect(getPlaceName({lat: 23.5, lon: 120.9}, false, false, places)).toBe('');
});

test('nothing of the dead is written on a picture or on its file', () => {
	expect(PhotoConfig.mark + PhotoConfig.file).toMatch(/^[\w.-]+$/);

	const code = fs.readFileSync('src/app/photo/PhotoMode.ts', 'utf8') + fs.readFileSync('src/app/photo/PhotoScreen.ts', 'utf8');
	expect(code).not.toMatch(/GameName|GAME_NAME|[屍鬼]/);
});

test('the slider and how much is seen are the same thing', () => {
	const [close, wide] = PhotoConfig.fov;

	expect([fovOf(0), fovOf(1), fovOf(7), fovOf(-7)]).toEqual([wide, close, close, wide]);
	expect(fovOf(shareOf(50))).toBeCloseTo(50);
	expect([shareOf(10), shareOf(120)]).toEqual([1, 0]);
});
