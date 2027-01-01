import * as fs from 'fs';
import * as path from 'path';
import {
	applyDuel, createRound, describeClosed, Duel, DuelDefaults, isOpen, listenDuel, passRound, readMessage, takeBite, takeShots, timeLeft
} from "./duel";

beforeEach(() => applyDuel({on: true, url: 'https://x.test/room', seconds: 60, headStart: 10, biteRest: 2, bites: 2, shots: 10, head: 3}));

const started = (role: 'zombie' | 'survivor'): ReturnType<typeof createRound> => ({...createRound(role), startsAt: 1000});

test('nothing counts before the head start is over', () => {
	const round = started('survivor');
	expect(isOpen(createRound('zombie'), 1e9)).toBe(false);
	expect(takeBite(round, 10999, 1)).toBe(false);
	expect(takeShots(round, 10999, 5, 0)).toBe(false);
	expect(takeBite(round, 11000, 1)).toBe(true);
});

test('enough bites and the zombie has won; one bite told twice counts once, one from far off not at all', () => {
	const round = started('survivor');
	expect(takeBite(round, 12000, 1)).toBe(true);
	expect(takeBite(round, 12100, 1)).toBe(false);
	expect(takeBite(round, 15000, 30)).toBe(false);
	expect(takeBite(round, 15000, NaN)).toBe(false);
	expect(round.winner).toBeNull();
	expect(takeBite(round, 15000, 2)).toBe(true);
	expect(round.winner).toBe('zombie');
	expect(takeBite(round, 20000, 1)).toBe(false);
});

test('enough shots and the survivor has won; the head counts more, made-up numbers do little', () => {
	const round = started('zombie');
	expect(takeShots(round, 12000, 1, 2)).toBe(true);
	expect(round.shots).toBe(7);
	expect(takeShots(round, 12000, NaN, -5)).toBe(false);
	takeShots(round, 12000, 3, 0);
	expect(round.winner).toBe('survivor');
});

test('held out until the end: the survivor has won, and what was won stays won', () => {
	const round = started('survivor');
	passRound(round, 70999);
	expect(round.winner).toBeNull();
	expect(timeLeft(round, 70999)).toBe(1);
	passRound(round, 71000);
	expect(round.winner).toBe('survivor');
	const lost = {...started('survivor'), winner: 'zombie' as const};
	passRound(lost, 1e9);
	expect(lost.winner).toBe('zombie');
	const waiting = createRound('survivor');
	passRound(waiting, 1e9);
	expect(waiting.winner).toBeNull();
});

test('messages from outside are looked at before they are believed', () => {
	expect(readMessage(['at', 1, 2, 3, 4, 5, 0])).not.toBeNull();
	expect(readMessage(['go', Date.now(), [['rain', 60], ['clear', 0]]])).not.toBeNull();

	for (const junk of [null, 'bite', {}, [], ['at', 1, 2], ['at', 1, 2, 3, 4, 5, '0'], ['won', 'me'], ['shot', 1], ['go', Infinity, [['clear', 0]]], ['go', 1], ['go', 1, []], ['go', 1, [['hail', 0]]], ['go', 1, [['rain', '5']]], ['role', 'zombie'], ['bite', 1], ['what']]) {
		expect(readMessage(junk)).toBeNull();
	}
});

test('settings: off without an address or without a yes, odd numbers fall back', () => {
	const told: boolean[] = [];
	const stop = listenDuel(isOn => told.push(isOn));
	applyDuel({on: true, url: 'javascript:1'});
	expect(Duel.on).toBe(false);
	applyDuel({on: 'yes', url: 'https://x.test'});
	expect(Duel.on).toBe(false);
	applyDuel({on: true, url: 'https://x.test', bites: 0, pace: 99, seconds: 120});
	expect(Duel).toEqual({...DuelDefaults, on: true, url: 'https://x.test', seconds: 120});
	applyDuel();
	expect(Duel).toEqual(DuelDefaults);
	expect(told).toEqual([true, false, false, true, false]);
	stop();
});

test('config.json: everything in it is taken as it is written', () => {
	const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/config.json'), 'utf8'));
	applyDuel(config.duel);
	expect(Duel).toEqual({...DuelDefaults, ...config.duel});
});

test('full for the day says when it is back: the gate counts by the UTC day', () => {
	expect(describeClosed('busy')).toContain('早上 8 點');
});
