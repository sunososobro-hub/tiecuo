import MathUtils from "../../math/MathUtils";
import {findGroveMistakes, getGroveTrees, planGrove} from "./grove";
import {createYard, findAtHouse, getHouseFrame, getHouseMiddle, getParking, placeTowards} from "./house";
import {getSurvival} from "./survival";

const {home} = getSurvival().outbreak;
const frame = getHouseFrame(home);
const many = {...home, trees: {...home.trees, count: 120, reach: 60}};

test('the trees stand around the yard: none in it, on the way to the road, where people come from, or at the car', () => {
	const trees = planGrove(many);
	const isYard = createYard(home);
	const car = getParking(home);
	expect(trees.length).toBeGreaterThan(60);
	expect(planGrove(many)).toEqual(trees);

	for (const tree of trees) {
		const {out, right} = findAtHouse(frame, tree);
		expect(isYard(tree.x, tree.z)).toBe(false);
		expect(out > 0 && Math.abs(right) < 10).toBe(false);
		expect(Math.hypot(tree.x - car.x, tree.z - car.z)).toBeGreaterThan(6 * frame.scale);
		expect(tree.height).toBeGreaterThanOrEqual(home.trees.height[0]);

		for (const way of home.from) {
			for (let metres = 10; metres < 60; metres += 1) {
				const at = placeTowards(frame, way, metres);
				expect(Math.hypot(at.x - tree.x, at.z - tree.z)).toBeGreaterThan(5 * frame.scale);
			}
		}
	}
});

test('the file says how many, how far and how near to each other', () => {
	expect(planGrove(home).length).toBeLessThanOrEqual(home.trees.count);
	expect(planGrove({...home, trees: {...home.trees, count: 0}})).toEqual([]);
	const middle = getHouseMiddle(frame);
	const trees = planGrove(home);
	trees.forEach(({x, z}, i) => {
		expect(Math.hypot(x - middle.x, z - middle.z)).toBeLessThanOrEqual(home.trees.reach * frame.scale);
		trees.slice(i + 1).forEach(other => expect(Math.hypot(x - other.x, z - other.z)).toBeGreaterThan(home.trees.gap * frame.scale));
	});
	expect(findGroveMistakes(home.trees)).toEqual([]);
	expect(findGroveMistakes({...home.trees, count: 900})[0]).toContain('count');
	expect(findGroveMistakes({...home.trees, height: [9, 3]})[0]).toContain('height');
	expect(findGroveMistakes({...home.trees, haight: 1})[0]).toContain('haight');
	expect(findGroveMistakes(undefined).length).toBeGreaterThan(0);
});

test('each tile has its own of them, and all together are all of them', () => {
	const {x, y} = MathUtils.degrees2tile(home.lat, home.lon, 16);
	const [tileX, tileY] = [Math.floor(x), Math.floor(y)];
	const found = [-1, 0, 1].flatMap(dx => [-1, 0, 1].flatMap(dy => getGroveTrees(home, tileX + dx, tileY + dy)));
	expect(found).toHaveLength(planGrove(home).length);
	expect(getGroveTrees(home, tileX + 5, tileY)).toEqual([]);
});
