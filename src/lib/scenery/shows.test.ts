import * as fs from "fs";
import * as path from "path";
import {BalloonGame, Balloons, getBalloonY, getPrize, Pachinko, PachinkoGame, Pins} from "./booths";
import {getCues, getLine, getPuppet, ShowFile} from "./shows";
import {getSceneryTime, ScenerySky} from "./start";

const Resources = path.join(__dirname, '../../resources');
const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(Resources, name), 'utf8'));
const {puppets, beam}: ShowFile = read('reserved/town/shows.json');

/** A source of chance that is the same each time */
const createRandom = (seed: number) => (): number => (seed = seed * 16807 % 2147483647) / 2147483647;

describe('the glove puppets', () => {
	const names = Object.keys(puppets.cast);

	test('models, sounds and roles are all there', () => {
		const slots = read('modelSlots.json').models;
		const library = read('libraryFiles.json');

		names.forEach(name => expect(slots[puppets.cast[name].slot]).toBeDefined());
		expect(Object.keys(puppets.keys).sort()).toEqual([...names].sort());
		[...puppets.lines, ...puppets.moves].forEach(([, who]) => expect(names).toContain(who));
		puppets.cues.forEach(([, sound]) => expect(library[puppets.sounds[sound].path]).toBeDefined());
		expect(beam.long).toBeGreaterThan(0);
	});

	test('whoever speaks is on the stage, and nobody is beside it', () => {
		for (const [at, who] of puppets.lines) {
			const pose = getPuppet(puppets, who, at + 1);

			expect(pose.isSeen).toBe(true);
			expect(getLine(puppets, at + 1)?.[1]).toBe(who);
		}

		for (let time = 0; time < puppets.seconds; time += 0.5) {
			for (const who of names) {
				const {isSeen, x, y} = getPuppet(puppets, who, time);

				expect(!isSeen || Math.abs(x) < 3).toBe(true);
				expect(y).toBeLessThan(0.7);
			}
		}
	});

	test('the play begins and ends with an empty stage', () => {
		names.forEach(who => [0, puppets.seconds - 0.1].forEach(time => expect(getPuppet(puppets, who, time).isSeen).toBe(false)));
		expect(getLine(puppets, puppets.seconds - 1)).toBeNull();
	});

	test('a sound is heard once, also over the end of the play', () => {
		const show = {cues: [[0, 'a'], [5, 'b'], [419, 'c']] as [number, string][]};

		expect(getCues(show, 4, 5)).toEqual(['b']);
		expect(getCues(show, 5, 6)).toEqual([]);
		expect(getCues(show, 418, 1)).toEqual(['a', 'c']);
	});
});

describe('the booths of the night market', () => {
	test('a balloon aimed at bursts, and the twelfth shot is the last', () => {
		const game = new BalloonGame(createRandom(7));

		for (let i = 0; i < Balloons.shots; i++) {
			game.update(0.5);
			expect(game.isOver).toBe(false);

			const aim = game.balloons.find(({popped}) => popped === null);

			expect(game.shoot(aim.x, getBalloonY(aim, game.time))).toBe(true);
		}

		expect(game.score).toBe(Balloons.shots);
		expect(game.isOver).toBe(true);
		expect(game.shoot(0.5, 0.5)).toBe(false);
	});

	test('all balloons are on the board', () => {
		new BalloonGame(createRandom(3)).balloons.forEach(({x, y}) => {
			expect(x - Balloons.radius).toBeGreaterThan(0);
			expect(x + Balloons.radius).toBeLessThan(1);
			expect(y + Balloons.radius).toBeLessThan(Balloons.tall);
		});
	});

	test('every ball comes down into a slot, wherever it is let go', () => {
		const game = new PachinkoGame(createRandom(11));

		for (let i = 0; i < Pachinko.balls; i++) {
			expect(game.launch(i / (Pachinko.balls - 1))).toBe(true);
			expect(game.launch(0.5)).toBe(false);

			let seconds = 0;

			while (game.ball && seconds < 20) {
				game.update(1 / 30);
				seconds += 1 / 30;
				expect(!game.ball || game.ball.x > 0 && game.ball.x < 1).toBe(true);
			}

			expect(game.ball).toBeNull();
			// the time of the round goes on meanwhile; here every ball is to have its turn
			game.time = 0;
		}

		expect(game.score).toBeGreaterThanOrEqual(Pachinko.balls * Math.min(...Pachinko.slots));
		expect(game.isOver).toBe(true);
	});

	test('there is room between two pins for a ball', () => {
		const [first, second] = Pins;

		expect(second.x - first.x).toBeGreaterThan(2 * (Pachinko.ball + Pachinko.pin));
	});

	test('the prize is the best one that the points are enough for', () => {
		const prizes: [number, string][] = [[9, 'bear'], [5, 'mill'], [0, 'sticker']];

		expect(['bear', 'mill', 'sticker']).toEqual([12, 8, 0].map(score => getPrize(prizes, score)));
	});
});

test('the hour one picks is of the same day in Taiwan, and the usual one stays as it is', () => {
	expect(getSceneryTime('sky')).toBe(ScenerySky.time);
	expect(new Date(getSceneryTime('21')).toISOString()).toBe('2026-06-15T13:00:00.000Z');
	expect(new Date(getSceneryTime('6')).toISOString()).toBe('2026-06-14T22:00:00.000Z');
});
