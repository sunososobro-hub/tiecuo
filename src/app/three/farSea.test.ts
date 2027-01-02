import {readFileSync} from 'fs';
import {showIsland} from '../../lib/scenery/island';
import {getFarSea} from './farSea';

jest.mock('three/tsl', () => {
	const node: any = new Proxy(() => node, {get: (_, name) => name === 'then' ? undefined : node});

	return new Proxy({}, {get: () => (): any => node});
}, {virtual: true});
jest.mock('./waterSurface', () => ({getOpenSea: (): object => ({color: 'sea'})}));

afterEach(() => showIsland(false));

test('only the scenery mode draws a sea beyond the tiles: the other games keep their ground (#1031)', () => {
	const {float} = require('three/tsl');
	const ask = (): unknown => getFarSea(null, float(0), float(0), float(500), float(0), float(1), () => null);

	expect(ask()).toBeNull();
	showIsland(true);
	expect(ask()).toMatchObject({color: 'sea'});
});

test('config.json has the clear air of the scenery mode, and that of the others is as it was', () => {
	const {tuning, look, looks} = JSON.parse(readFileSync('src/resources/config.json', 'utf8'));

	expect(looks.scenery.light.haze).toBeLessThan(0.3);
	expect(look).toBe('default');
	expect(tuning.light).toMatchObject({haze: 1, mist: 1});
});
