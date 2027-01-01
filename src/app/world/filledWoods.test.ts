import * as config from "~/resources/config.json";

jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import hasFilledWoods from "~/app/world/filledWoods";

test('the address switches the filled woods, else config.json does', () => {
	const {filled} = (<{default: typeof config}><unknown>config).default.woods;

	expect(hasFilledWoods('')).toBe(filled);
	expect(hasFilledWoods('?nostats=1')).toBe(filled);
	expect(hasFilledWoods('?filledwoods=0')).toBe(false);
	expect(hasFilledWoods('?filledwoods=1')).toBe(true);
});
