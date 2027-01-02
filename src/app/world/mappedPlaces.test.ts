import * as config from "~/resources/config.json";

jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import getMappedPlaces from "~/app/world/mappedPlaces";

const {mappedCrossings, mappedTemples, mappedParks} = (<{default: typeof config}><unknown>config).default;

test('config.json switches them, else the address', () => {
	expect(getMappedPlaces('?nostats=1')).toEqual({
		crossings: mappedCrossings.mapped ? mappedCrossings.rules : null,
		temples: mappedTemples.mapped ? mappedTemples.rules : null,
		parks: mappedParks.mapped ? mappedParks.rules : null
	});
	expect(getMappedPlaces('?crossings=0&temples=0&parks=0')).toEqual({crossings: null, temples: null, parks: null});
	expect(getMappedPlaces('?crossings=1&temples=1&parks=1')).toEqual({
		crossings: mappedCrossings.rules, temples: mappedTemples.rules, parks: mappedParks.rules
	});
});
