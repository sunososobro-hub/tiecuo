import {readFileSync} from 'fs';
import {withLook} from './look';
import {applyMaterials, applyTuning, Film, Materials, Tuning} from './tuning';

const Config = {
	tuning: {game: {sightDay: 20}, light: {exposure: 1.1, haze: 2, film: {saturation: 1.2, curve: 0.3}}},
	materials: {road: {roughness: 0.8, normal: 1.5}},
	look: 'default',
	looks: {
		default: {},
		night: {light: {haze: 3, film: {saturation: 0.7}}, materials: {road: {roughness: 0.5}, terrain: {grime: 2}}, game: {sightDay: 1}},
		broken: {light: {haze: 'thick', film: {saturation: 9, shadows: [1, 1]}}, materials: 'shiny'}
	}
};

const apply = (config: unknown, asked: string | null = null): void => {
	const {tuning, materials} = withLook(config, asked);

	applyTuning(tuning);
	applyMaterials(materials);
};

afterEach(() => apply({}));

test('a look changes only what it writes, of the light and the materials', () => {
	apply(Config, 'night');

	expect(Tuning.light).toMatchObject({exposure: 1.1, haze: 3});
	expect(Film).toMatchObject({saturation: 0.7, curve: 0.3});
	expect(Materials.road).toEqual({roughness: 0.5, normal: 1.5});
	expect(Materials.terrain.grime).toBe(2);
	// how the game plays is not part of a look
	expect(Tuning.game.sightDay).toBe(20);
});

test('the look of the file, or the one the address asks for', () => {
	apply({...Config, look: 'night'});
	expect(Tuning.light.haze).toBe(3);

	apply({...Config, look: 'night'}, 'default');
	expect(Tuning.light.haze).toBe(2);
});

test('a name that is not there is default', () => {
	for (const name of ['nope', '', 'constructor']) {
		apply({...Config, look: 'night'}, name);
		expect(Tuning.light.haze).toBe(2);
	}

	apply({...Config, look: 7});
	expect(Tuning.light.haze).toBe(2);
});

test('nonsense in a look gives the usual value', () => {
	apply(Config, 'broken');

	expect(Tuning.light).toMatchObject({haze: 1, exposure: 1.1});
	expect(Film).toEqual({saturation: 1.04, curve: 0.3, shadows: [0.985, 0.995, 1.03], highlights: [1.03, 1, 0.965]});
	expect(Materials.road.roughness).toBe(0.8);

	expect(() => apply({look: 'x', looks: 'x', tuning: 'x', materials: 3}, 'x')).not.toThrow();
	expect(() => apply(null)).not.toThrow();
});

test('the config of the site: default changes nothing, and every look is in range', () => {
	const config = JSON.parse(readFileSync('src/resources/config.json', 'utf8'));

	expect(config.look).toBe('default');
	expect(config.looks.default).toEqual({});

	apply(config);
	expect(Film).toEqual({saturation: 1.04, curve: 0.2, shadows: [0.985, 0.995, 1.03], highlights: [1.03, 1, 0.965]});

	for (const [name, look] of Object.entries<any>(config.looks)) {
		apply(config, name);
		expect(Tuning.light).toMatchObject(Object.fromEntries(Object.entries(look.light ?? {}).filter(([key]) => key !== 'film' && key !== 'keys')));
		expect(Film).toMatchObject(look.light?.film ?? {});

		for (const [group, values] of Object.entries(look.materials ?? {})) {
			expect((Materials as any)[group]).toMatchObject(values as object);
		}
	}
});

it('gives the scenery mode its own style, before the one in use and after the one asked for (#1031)', () => {
	const styles = {tuning: {light: {haze: 1}}, look: 'night', looks: {night: {light: {haze: 3}}, scenery: {light: {haze: 0.15}}}};

	expect(withLook(styles, null, 'scenery').tuning.light.haze).toBe(0.15);
	expect(withLook(styles, 'night', 'scenery').tuning.light.haze).toBe(3);
	expect(withLook(styles, null).tuning.light.haze).toBe(3);
});
