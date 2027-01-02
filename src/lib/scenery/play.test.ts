import * as fs from "fs";
import * as path from "path";
import {toMap} from "~/lib/scenery/island";
import {
	addNote, askAgain, beginAsking, emptySave, findSight, getFerry, hearAnswer, isPitied, LotsFile, pickNearest, pickSpot, PlayFile, readSave,
	Rounds, ThreadRounds, toWalkYaw
} from "~/lib/scenery/play";

const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/reserved', name), 'utf8'));
const play: PlayFile = read('town/play.json');
const lots: LotsFile = read('town/lots.json');
const library: Record<string, string> = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/libraryFiles.json'), 'utf8'));

/** The names of the nodes of a file of things */
const readNodes = (name: string): string[] => {
	const bytes = fs.readFileSync(path.join(__dirname, '../../resources/reserved/town', name));

	return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')).nodes.map((node: {name: string}) => node.name);
};
const things = readNodes('night_things.glb');

describe('what one can do on the island', () => {
	test('every deed has its words, its sound and what it lights', () => {
		for (const {id, deeds, lot} of play.spots) {
			expect(deeds.length).toBeGreaterThan(0);
			expect(deeds.length).toBeLessThan(9);

			for (const deed of deeds) {
				if (!['kneel', 'jiao', 'lot', 'card', 'read', 'thread', 'booth'].includes(deed.do)) {
					expect([id, deed.label, deed.lines?.length > 0, !!deed.key]).toEqual([id, deed.label, true, true]);
				}

				if (deed.sound) {
					expect(play.sounds[deed.sound]).toBeDefined();
				}

				if (deed.do === 'booth') {
					// whoever hits nothing wins something too, and the best comes first
					expect(deed.prizes[deed.prizes.length - 1][0]).toBe(0);
					expect(deed.prizes.map(([least]) => least)).toEqual(deed.prizes.map(([least]) => least).sort((a, b) => b - a));
				}

				if (deed.do === 'eat') {
					expect(things).toContain(deed.thing);
				}

				if (deed.lamp) {
					expect(play.lamps[deed.lamp].at.length).toBeGreaterThan(0);
				}

				if (deed.do === 'lot') {
					expect(lots.sets[lot]).toBeDefined();
				}
			}
		}

		Object.values(play.sounds).forEach(({path: file}) => expect(library[file]).toBeDefined());
	});

	test('the small temples, the lamps, the stones and the seats are all there', () => {
		const ids = play.spots.map(({id}) => id);

		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toEqual(expect.arrayContaining(['wenchang', 'yuelao', 'caishen', 'tudi', 'mazu', 'guangming', 'pingan', 'spring', 'tower', 'tags', 'dragon']));
		expect(play.steles).toHaveLength(18);
		expect(play.scopes).toHaveLength(2);
		play.seats.forEach(({kind}) => expect(play.seatKinds[kind]).toBeDefined());
		// where one eats, each place is seven numbers: nothing else belongs in that list
		play.spots.flatMap(({deeds}) => deeds.flatMap(({seats = []}) => seats)).forEach(seat => expect(seat).toHaveLength(7));
	});

	test('a whole reading for each lot', () => {
		const old = read('temple/fortunes.json').poems;

		for (const {poems, about, said} of Object.values(lots.sets)) {
			const all = poems === 'guanyin' ? old : lots.poems[poems];

			expect(said).toHaveLength(all.length);
			all.forEach((lines: string[]) => expect(lines).toHaveLength(4));
			said.forEach(one => expect(one.length).toBe(about.length + 1));
		}
	});

	test('the nearest spot on this floor', () => {
		const {at} = play.spots.find(({id}) => id === 'wenchang');

		expect(pickSpot(play.spots, at[0], at[1], at[2]).id).toBe('wenchang');
		expect(pickSpot(play.spots, at[0], at[1] + 30, at[2])).toBeNull();
		expect(pickNearest(play.steles, play.steles[3].at[0] + 1, play.steles[3].at[1], play.steles[3].at[2], 4)).toBe(play.steles[3]);
		expect(pickNearest(play.seats, 0, 500, 0, 1)).toBeNull();
	});

	test('the turns of the file are those one walks by', () => {
		for (const turn of [0, 1, 2.5, -2]) {
			const [from, to] = [toMap(0, 0), toMap(Math.sin(turn), Math.cos(turn))];

			expect(Math.cos(toWalkYaw(turn) - Math.atan2(to.z - from.z, to.x - from.x))).toBeCloseTo(1, 5);
		}
	});

	test('the thread: three holy answers, three rounds a day, and the third day is kind', () => {
		const asking = beginAsking();

		expect(askAgain(asking, 'a')).toBe('asked');
		expect([true, true, true].map(holy => hearAnswer(asking, holy))).toEqual(['more', 'more', 'got']);
		expect(askAgain(asking, 'a')).toBe('got today');

		for (const day of ['b', 'c', 'd']) {
			for (let i = 0; i < ThreadRounds; i++) {
				expect(isPitied(asking)).toBe(false);
				expect(askAgain(asking, day)).toBe('asked');

				if (day !== 'd' || i < 2) {
					expect(hearAnswer(asking, false)).toBe('lost');
				}
			}

			if (day !== 'd') {
				expect(askAgain(asking, day)).toBe('no rounds left');
			}
		}

		expect(isPitied(asking)).toBe(true);
	});

	test('round the great figure: three rounds to the right, and none for going back', () => {
		const {middle: [x, z], heights} = play.round;
		const walk = (rounds: Rounds, sign: number, turns: number): number => Array.from({length: turns * 100}, (_, i) => i * sign * Math.PI / 50)
			.filter(angle => rounds.walk(x + Math.cos(angle) * 60, heights[0] + 6, z + Math.sin(angle) * 60)).length;

		expect(walk(new Rounds(play.round), 1, 3.1)).toBe(3);
		expect(walk(new Rounds(play.round), -1, 3.1)).toBe(0);
	});

	test('the boat goes there and back, and lies still at both ends', () => {
		const {line, speed, stay} = play.ferry;
		const cross = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) / speed;

		expect(getFerry(play.ferry, stay / 2)).toMatchObject({x: line[0][0], z: line[0][1], isMoving: false});
		expect(getFerry(play.ferry, stay * 1.5 + cross)).toMatchObject({x: line[1][0], z: line[1][1], isMoving: false});
		expect(getFerry(play.ferry, stay + cross / 2).isMoving).toBe(true);
	});

	test('a telescope names what it is on', () => {
		const [name, x, y, z] = play.sights[0];
		const {eye} = play.scopes[0];

		expect(findSight(play.sights, eye, Math.atan2(x - eye[0], z - eye[2]), Math.atan2(y - eye[1], Math.hypot(x - eye[0], z - eye[2]))).name).toBe(name);
		expect(findSight([], eye, 0, 0)).toBeNull();
	});

	test('what is kept of an older page, or of nonsense, is still of use', () => {
		expect(readSave(null)).toEqual(emptySave());
		expect(readSave('{"notes": 3, "minutes": "x"}')).toEqual(emptySave());

		const save = readSave('{"lamps": {"ping": 2}}');

		Array.from({length: 20}, (_, i) => addNote(save, 'wish', `${i}`, ''));
		expect(save.lamps.ping).toBe(2);
		expect(save.notes.wish).toHaveLength(12);
		expect(save.notes.wish[11].text).toBe('19');
	});
});
