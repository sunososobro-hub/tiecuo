import {CarKinds, RoadRank} from "../cars";
import {isOverlapping} from "../footprint";
import {createLane, getFootprint, Lane} from "../traffic";
import {burn, countAhead, getFillSeconds, getOthersTank} from "./fuel";
import {planFuelLine} from "./fuelLine";
import {advanceStory, createStory, getEvents} from "./progress";
import {getSurvival} from "./survival";

const scenario = getSurvival();
const {fuel} = scenario.outbreak;

test('driving empties the tank and never below nothing; a full one goes as far as the file says', () => {
	expect(burn(1, 0, fuel)).toBe(1);
	expect(burn(1, fuel.tankKm * 500, fuel)).toBeCloseTo(0.5);
	expect(burn(1, -1000, fuel)).toBeLessThan(1);
	expect(burn(0.01, 1e6, fuel)).toBe(0);
	expect(burn(1, 1000, {...fuel, tankKm: 1})).toBe(0);

	const others = Array.from({length: 200}, (_, i) => getOthersTank(`car ${i}`));
	expect(Math.min(...others)).toBeGreaterThanOrEqual(0.2);
	expect(Math.max(...others)).toBeLessThanOrEqual(0.8);
	expect(getOthersTank('car 1')).toBe(others[1]);
});

test('to the shop and back (3.8 km from the house by the river) takes about a tenth, and what one starts with lasts five such days', () => {
	const trip = 1 - burn(1, 3800, fuel);
	expect(trip).toBeGreaterThanOrEqual(0.08);
	expect(trip).toBeLessThanOrEqual(0.12);
	expect(burn(fuel.start, 5 * 3800, fuel)).toBeGreaterThan(0);
	expect(burn(fuel.start, 6 * 3800, fuel)).toBe(0);
});

test('with others in line it takes longer, and they get fewer before one', () => {
	expect(getFillSeconds(fuel, true) - getFillSeconds(fuel, false)).toBe(fuel.waitSeconds);
	const ahead = [0, 0.3, 0.6, 1, 2].map(part => countAhead(fuel, part * fuel.waitSeconds, 5));
	expect(ahead[0]).toBe(5);
	expect(ahead).toEqual([...ahead].sort((a, b) => b - a));
	expect(ahead.slice(-2)).toEqual([0, 0]);
	expect(countAhead({...fuel, waitSeconds: 0}, 0, 5)).toBe(0);
});

test('the line is there from the second day on, and gone when the fuel is: that comes on the third day and stays', () => {
	const story = createStory(scenario);
	const at = (day: number): string[] => {
		advanceStory(scenario, story, day);

		return getEvents(scenario, story, 'suburb').map(({id}) => id).filter(id => id.startsWith('fuel'));
	};

	expect(at(2)).toEqual([]);
	expect(at(2.4)).toEqual(['fuelQueue']);
	expect(at(3.6)).toContain('fuelGone');
	expect(at(4.5)).toContain('fuelGone');
	expect(at(5.9)).toContain('fuelGone');
});

describe('the vehicles before the station', () => {
	const road = (points: [number, number][], oneway = false): Lane => (
		{...createLane({points, half: 4, oneway, rank: RoadRank.Street}, 1), vehicles: []}
	);
	const east = road([[0, 0], [120, 0]]);

	test('stand one behind the other on the side of the station, none in another, and never more than asked for', () => {
		for (const [z, heading] of [[15, Math.PI / 2], [-15, -Math.PI / 2]]) {
			const line = planFuelLine([east], 7, 60, z, 1, 7);
			expect(line.length).toBeGreaterThan(4);
			expect(line.length).toBeLessThanOrEqual(7);

			for (const [i, one] of line.entries()) {
				// with z to the south, the station south of the road is on the right of somebody driving east
				expect(one.heading).toBeCloseTo(heading);
				expect(Math.sign(one.z)).toBe(Math.sign(z));
				expect((one.x - 60) * Math.sin(heading)).toBeLessThan(0);
				line.slice(0, i).forEach(other => (
					expect(isOverlapping(getFootprint(one.vehicle, one), getFootprint(other.vehicle, other), 1)).toBe(false)
				));
			}
		}

		expect(planFuelLine([east], 7, 60, 15, 1, 7)).toEqual(planFuelLine([east], 7, 60, 15, 1, 7));
		expect(planFuelLine([east], 7, 60, 15, 1, 0)).toEqual([]);
	});

	test('rather take the road with room for them, keep to the way of a one-way street, and need a road at all', () => {
		const short = road([[55, 8], [62, 8]]);
		expect(planFuelLine([short, east], 7, 60, 15, 1, 5).every(({z}) => Math.abs(z) < 4)).toBe(true);
		expect(planFuelLine([road([[0, 0], [120, 0]], true)], 7, 60, -15, 1, 5).every(({heading}) => Math.abs(heading - Math.PI / 2) < 1e-6)).toBe(true);
		expect(planFuelLine([east], 7, 60, 90, 1, 5)).toEqual([]);
		expect(planFuelLine([], 7, 60, 15, 1, 5)).toEqual([]);
		expect(planFuelLine([east], 7, 60, 15, 1, 7).filter(({vehicle}) => vehicle.type === 'car')
			.every(({vehicle}) => CarKinds[vehicle.kind].body !== 'bus')).toBe(true);
	});
});
