import * as fs from "fs";
import type {MapmoorApi} from "~/lib/mapmoor";
import type TerrainHeightProviderType from "./TerrainHeightProvider";

/** The page asks for heights from its first frame on, the map code comes later */
test('before the map code there is no ground yet; then all that was asked for comes', async () => {
	jest.resetModules();

	const {setMapmoor} = require("~/lib/mapmoor") as {setMapmoor(release: MapmoorApi): void};
	const Provider = require("./TerrainHeightProvider").default as typeof TerrainHeightProviderType;
	const fetchHeights = jest.fn(async () => new Float32Array(512 * 512).fill(7));
	const heights = new Provider(12, 13, {fetchHeights, keepsFullSize: true});
	const onChange = jest.fn();
	const owner = {};

	heights.earthworks.onChange = onChange;
	expect(heights.getHeightGlobalInterpolated(0, 0, true)).toBe(0);
	heights.setFallbackState(false);
	expect(heights.getHeightGlobalInterpolated(0, 0, true)).toBeNull();
	expect(heights.getLandHeight(0, 0, false)).toBeNull();
	expect(heights.earthworks.getChange(0, 0)).toBe(0);
	expect(heights.heightLoader.getBitmap(2048, 2047, 12, 1)).toBeNull();
	heights.update();

	const asked = heights.heightLoader.getOrLoadTile(2048, 2047, 12, owner);

	setMapmoor(new Function(`${fs.readFileSync("mapmoor/mapmoor.js", "utf8")}\nreturn Mapmoor;`)());
	await new Promise(resolve => setTimeout(resolve));
	expect(fetchHeights).not.toHaveBeenCalled();
	heights.update();
	expect((await asked).tracker.isUsed()).toBe(true);
	expect(fetchHeights.mock.calls).toEqual([[2048, 2047, 12]]);

	// still used, so it stays; the state that was set before holds
	heights.update();
	expect(heights.getLandHeight(100, 100, false)).toBeCloseTo(7);
	expect(heights.heightLoader.getBitmap(2048, 2047, 12, 0).fetchNearest(3, 3)).toBe(7);

	heights.earthworks.add({index: new Int16Array(18 * 18).fill(-1).fill(0, 19, 20), blocks: new Float32Array(672).fill(2)}, 0, 0);
	expect(onChange).toHaveBeenCalledTimes(1);
	expect(heights.earthworks.isEmpty).toBe(false);
	expect(heights.getHeightGlobalInterpolated(5, 5, true)).toBeGreaterThan(7);
});
