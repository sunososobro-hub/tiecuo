import {applySpawn, StartPlaces} from "./mode";

const usual = {...StartPlaces.zombie};

afterEach(() => applySpawn());

test('config.json moves the zombie start, also for who already holds it', () => {
	const held = StartPlaces.zombie;

	applySpawn({lat: 25.0299, lon: 121.5358, yaw: 90});
	expect(held).toEqual({lat: 25.0299, lon: 121.5358, yaw: 90});
});

test('a missing or unusable one stays the built-in place', () => {
	for (const raw of [undefined, null, {}, {lat: 25, lon: 121.5}, {lat: '25', lon: 121.5, yaw: 0}, {lat: 121.5, lon: 25, yaw: 0}]) {
		applySpawn({lat: 25.0299, lon: 121.5358, yaw: 90});
		applySpawn(raw);
		expect(StartPlaces.zombie).toEqual(usual);
	}
});
