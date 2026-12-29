import {execFileSync} from "child_process";
import {fastestSeconds, fromScore, isNameAllowed, isPossible, MostInfected, toScore} from "./infectionScore";
import {People} from "./island";
import {Rules} from "./infection";

it('counts the whole island', () => expect(MostInfected).toBe(People));

it('sorts by the infected first, then by the shorter time', () => {
	expect(toScore(11, 9999)).toBeGreaterThan(toScore(10, 1));
	expect(toScore(10, 60)).toBeGreaterThan(toScore(10, 61));
	expect(toScore(10, 60)).toBe(toScore(10, 60.9));
	expect(fromScore(toScore(2000, 754))).toEqual({infected: 2000, seconds: 754});
});

it('refuses more than the island holds, nobody, and too fast', () => {
	expect(isPossible(toScore(MostInfected, 999))).toBe(true);
	expect(isPossible(toScore(MostInfected, 998))).toBe(false);
	expect(isPossible(toScore(MostInfected + 1, 9999))).toBe(false);
	expect(isPossible(toScore(0, 9999))).toBe(false);
	expect(isPossible(1.5)).toBe(false);
	expect(fastestSeconds(1)).toBe(0);
	// quicker than the teeth can be is never asked for
	expect(fastestSeconds(100)).toBeLessThan(99 * Rules.bitePause);
});

it('keeps a few words off the list', () => {
	expect(isNameAllowed('阿明')).toBe(true);
	expect(isNameAllowed('F u-c.k')).toBe(false);
	expect(isNameAllowed('靠 北')).toBe(false);
});

it('the server on a real SQLite: too fast, too many, twice, ties, taken up again (tools/board-server.mjs)', () => {
	expect(execFileSync('node', ['tools/board-server.mjs'], {encoding: 'utf8', stdio: 'pipe'})).toContain('board server: ok');
}, 30000);
