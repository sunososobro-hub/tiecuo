import * as fs from "fs";
import type Cast from "../people/Cast";
import folkPose, {folkMotion, FolkPoses} from "./folkPose";

jest.mock('../people/modelPeople', () => ({PhoneLike: false}));
jest.mock('../openPicture', () => ({default: jest.fn()}));

import IslandFolk from "./IslandFolk";
import {IslandRise, toMap} from "~/lib/scenery/island";

const Evening = Date.parse('2026-06-15T10:00:00Z');
const Night = Date.parse('2026-06-15T18:00:00Z');

describe('what they do', () => {
	const bones = ['Root', 'Chest', 'Head', ...['Thigh', 'Shin', 'Foot', 'UpperArm', 'Forearm', 'Grip'].flatMap(name => [`${name}.L`, `${name}.R`])];
	const frames = 4;
	const idle = {
		name: 'Idle', seconds: 1, metres: 0, frames, move: new Float32Array((frames + 1) * 3),
		turn: Object.fromEntries(bones.map(bone => [bone, Float32Array.from({length: (frames + 1) * 4}, (_, i) => Number(i % 4 === 3))]))
	};
	const motions = folkPose({Idle: idle}) as Record<string, typeof idle>;

	test.each(Object.keys(FolkPoses))('%s: a round ends as it began, without a jump on the way', pose => {
		const {turn, move, frames: count} = motions[folkMotion(pose)];

		expect(Array.from(move.slice(-3))).toEqual(Array.from(move.slice(0, 3)));

		for (const track of Object.values(turn)) {
			expect(Array.from(track.slice(-4))).toEqual(Array.from(track.slice(0, 4)));

			for (let i = 0; i < count; i++) {
				const same = [0, 1, 2, 3].reduce((sum, k) => sum + track[i * 4 + k] * track[i * 4 + 4 + k], 0);

				// less than 45 degrees in a twelfth of a second
				expect(Math.abs(same)).toBeGreaterThan(Math.cos(Math.PI / 8));
			}
		}
	});
});

describe('who is there', () => {
	const shown: Map<object, {x: number; y: number; z: number}> = new Map();
	const cast = {
		bodies: [{sex: 'male', age: 0.2}, {sex: 'male', age: 0.5}, {sex: 'male', age: 0.85}, {sex: 'female', age: 0.2}, {sex: 'female', age: 0.5}, {sex: 'female', age: 0.85}],
		getBones: (): never[] => [],
		putFolk: (who: object, look: number, dress: object, place: {x: number; y: number; z: number}): object => {
			shown.set(who, place);
			return {...place, look: null};
		}
	} as unknown as Cast;
	const said: string[] = [];
	const folk = new IslandFolk({getHeight: (): null => null, getCollision: (): null => null, say: (line): void => void said.push(line)});

	const look = (x: number, z: number, y: number, time: number, seconds: number = 1): object[] => {
		const at = toMap(x, z);

		for (let i = 0; i < seconds; i++) {
			shown.clear();
			folk.update(cast, at.x, at.z, y * IslandRise, time, 1);
		}

		return [...shown.keys()];
	};

	beforeAll(async () => {
		global.fetch = jest.fn(async (url: string) => url.endsWith('.json') ? {
			ok: true, json: async (): Promise<unknown> => JSON.parse(fs.readFileSync(`${__dirname}/../../../resources/reserved/town/folk.json`, 'utf8'))
		} : {ok: false, status: 404}) as unknown as typeof fetch;
		look(0, -20, 18, Evening);
		await new Promise(done => setTimeout(done, 50));
	});

	test('in the courtyard in the evening, no more than can be drawn, and fewer at night', () => {
		const evening = look(0, -20, 18, Evening).length;
		const night = look(0, -20, 18, Night).length;

		expect(evening).toBeGreaterThan(40);
		expect(evening).toBeLessThanOrEqual(56);
		expect(night).toBeGreaterThan(15);
		expect(night).toBeLessThan(evening);
	});

	test('nobody far from the town', () => {
		expect(look(900, 400, 0, Evening)).toEqual([]);
	});

	test('the keeper is on duty until nine, and greets with his first line', () => {
		const keeper = (who: object): boolean => /廟公/.test((who as {name?: string}).name ?? '');

		said.length = 0;
		expect(look(-11.2, -26, 18, Evening, 12).some(keeper)).toBe(true);
		expect(said[0]).toMatch(/^來拜拜喔/);
		expect(look(-11.2, -26, 18, Night).some(keeper)).toBe(false);
	});
});
