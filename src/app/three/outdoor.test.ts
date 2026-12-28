import loadOutdoor from './outdoor';

test('outdoor uses the already-selected release without performing another network load', async () => {
	const createOutdoorLight = Partmoor.createOutdoorLight;
	const OUTDOOR_KEYS = Partmoor.OUTDOOR_KEYS;
	expect(await loadOutdoor()).toEqual({createOutdoorLight, OUTDOOR_KEYS});
});
