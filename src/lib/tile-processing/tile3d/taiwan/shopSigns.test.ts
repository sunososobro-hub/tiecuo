import * as fs from "fs";
import {SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {getHouseHeight, HouseRecipes} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ShopSigns} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";

/** The box of a model, from the file the game ships */
const getBox = (file: string): {bottom: number; top: number} => {
	const data = fs.readFileSync(`src/resources/models/${file}`);
	const {accessors, meshes, nodes} = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
	const full: Record<number, number> = {5120: 127, 5122: 32767, 5126: 1};
	const ends = nodes.filter(({mesh}: {mesh?: number}) => mesh !== undefined).flatMap((
		{mesh, scale = [1, 1, 1], translation = [0, 0, 0]}: {mesh: number; scale?: number[]; translation?: number[]}
	) => meshes[mesh].primitives.flatMap(({attributes}: {attributes: {POSITION: number}}) => {
		const {min, max, componentType, normalized} = accessors[attributes.POSITION];

		return [min[1], max[1]].map(y => y / (normalized ? full[componentType] : 1) * scale[1] + translation[1]);
	}));

	return {bottom: Math.min(...ends), top: Math.max(...ends)};
};

describe('how high the shop signs are (mapmoor#143)', () => {
	it.each(ShopSigns.map(({name}, i): [string, number] => [name, i]))('%s is as high as its file', (_, i) => {
		const {bottom, top} = getBox(`shop_sign_${String(i + 1).padStart(2, '0')}.glb`);

		expect(top).toBeCloseTo(SignShape.tops[i], 2);
		expect(bottom).toBeCloseTo(SignShape.boardBottom, 2);
	});

	// Those are hung by mapmoor without a look at the wall
	it('every one fits on the lowest of the houses made of parts', () => {
		expect(Math.max(...SignShape.tops)).toBeLessThan(Math.min(...HouseRecipes.map(getHouseHeight)));
	});
});
