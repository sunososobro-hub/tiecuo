import {findRunOver, getRunSpeed, RunStreak} from "./runOver";
import getVehicleSpec from "./specs";
import {createDriveState} from "./drive";
import {addDown, createRecords, createTally, countKills, countRunOver, countTally} from "~/lib/game/records";

const spec = getVehicleSpec('car', 0);
// heading 0 drives towards +z
const car = (speed: number): ReturnType<typeof createDriveState> => ({...createDriveState({x: 0, z: 0, heading: 0}), speed});
const ahead = {x: 0, z: spec.length / 2};

it('runs over only what it moves into, and kills only when fast', () => {
	expect(findRunOver([ahead], car(0.5), spec, 1)).toHaveLength(0);
	expect(findRunOver([{x: 0, z: 20}, {x: 6, z: 0}], car(15), spec, 1)).toHaveLength(0);
	expect(findRunOver([ahead], car(-10), spec, 1)).toHaveLength(0);
	expect(findRunOver([ahead], car(3), spec, 1)[0].isDead).toBe(false);

	const [hit] = findRunOver([ahead], car(15), spec, 1);

	expect(hit.isDead).toBe(true);
	expect(hit.push.z).toBeGreaterThan(10);
	expect(hit.push.y).toBeGreaterThan(2);
});

it('loses a little speed and never stops', () => {
	expect(getRunSpeed(1)).toBeCloseTo(0.95);
	expect(getRunSpeed(30)).toBe(0.8);
});

it('slows the time for the first one and for a group, not one after another', () => {
	const streak = new RunStreak();

	expect(streak.add(1, 0)).toBe(true);
	expect(streak.add(1, 1)).toBe(false);
	expect(streak.add(1, 2)).toBe(false);
	// three within a moment
	expect(streak.add(1, 4)).toBe(false);
	expect(streak.add(1, 4.1)).toBe(false);
	expect(streak.add(1, 4.2)).toBe(true);
	expect(streak.add(1, 4.3)).toBe(false);
	expect(streak.add(1, 20)).toBe(true);
});

it('counts shot, in the head, run over, and shot then run over by the last blow', () => {
	const tally = createTally();

	addDown(tally, 'shot');
	addDown(tally, 'head');
	// wounded by the gun first: it went down under the wheels
	addDown(tally, 'ran');

	expect(tally).toEqual({shot: 2, heads: 1, ran: 1});
	expect(countTally(tally)).toBe(3);

	const records = createRecords();
	countRunOver(records);
	expect(countKills(records)).toBe(1);
});
