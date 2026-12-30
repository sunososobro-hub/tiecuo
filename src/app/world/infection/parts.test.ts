// Who takes the bite button, from the top of the list down (#869)
import {describe, expect, it, jest} from "@jest/globals";
import {createBody, getHelp, getLabel, InfectionPart, InfectionParts, InfectionStep, press} from "./parts";
import {createHuman, createInfection} from "../../../lib/game/infection";

// what brings in styles and pictures, which jest does not read
jest.mock("../story/ActionDock", () => ({}));
jest.mock("./HunterEye", () => ({__esModule: true, default: class {}}));
jest.mock("../interiors/doors", () => ({canBash: (): boolean => true, bashDoor: (): boolean => true}));

/** Everything the button can be for at once, or some of it */
const create = (has: {rival?: boolean; prey?: boolean; door?: boolean; window?: boolean; upstairs?: boolean}): {parts: InfectionPart[]; step: InfectionStep; done: string[]} => {
	const done: string[] = [];
	const handle = {x: 0, z: 1, isShutter: true, door: {}};
	const kit = {
		me: {heading: 0}, body: createBody(),
		say: (): void => {}, struck: () => done.push('咬'),
		place: {getHeight: () => 0, biteRival: () => has.rival && done.push('咬對手') > 0, controls: {
			personPosition: {x: 0, y: 0, z: 0}, feetHeight: 0, playDoorSound: () => done.push('撞門'), playCue: (): void => {},
			playFight: ([name]: string[]) => name === 'swing' && done.push('揮空'),
			collision: {isUpstairs: () => Boolean(has.upstairs), findHandle: () => has.door ? handle : null}
		}}
	};
	const game = createInfection({x: 0, z: 0});

	if (has.prey) {
		game.humans.push(createHuman({x: 0.8, z: 0}, 0, () => 0.5));
	}

	const step = {
		game, hunter: {x: 0, z: 0, yaw: 0, speed: 0}, seconds: 0.1, isRiding: false, isReady: true,
		world: {scale: 1, canSee: () => true, allows: () => true, floor: (): undefined => undefined, push: (_: object, x: number, z: number) => ({x, z})}
	} as unknown as InfectionStep;
	const parts = InfectionParts.map(([, Part]) => new Part(kit as any));
	kit.body.window = (): ReturnType<typeof kit.body.window> => has.window ? {label: '破窗', go: (): unknown => done.push('破窗')} : null;
	// only the door looks for something here
	parts[InfectionParts.findIndex(([name]) => name === '撞門')].look(step);

	return {parts, step, done};
};

describe('the bite button', () => {
	it('is asked for by these, in this order', () => {
		const {parts} = create({});

		expect(InfectionParts.filter((_, i) => parts[i].press).map(([name]) => name)).toEqual(['咬對手', '咬', '撞門', '破窗', '指路', '揮空']);
	});

	it.each([
		[{prey: true, door: true, window: true}, '咬', '咬'],
		[{door: true, window: true}, '撞門', '撞門'],
		[{window: true}, '破窗', '破窗'],
		[{}, '揮空', '咬']
	])('with %j: %s, and one only', (has, taken, label) => {
		const {parts, step, done} = create(has);

		expect(getLabel(parts, step)).toBe(label);
		press(parts, step);
		expect(done).toEqual([taken]);
	});

	it('goes to the other player before anybody else', () => {
		const {parts, step, done} = create({rival: true, prey: true, door: true});
		press(parts, step);

		expect(done).toEqual(['咬對手']);
	});

	it('goes to the door when the one in reach is on another floor', () => {
		const {parts, step, done} = create({prey: true, door: true, upstairs: true});
		press(parts, step);

		expect(done).toEqual(['撞門']);
	});
});

it('the list has one of each name, and its words come in its order', () => {
	const names = InfectionParts.map(([name]) => name);
	const {parts} = create({});

	expect(new Set(names).size).toBe(names.length);
	expect(getHelp(parts, false)).toEqual(['左鍵咬、撞門和破窗', 'T 吐舌頭', '按住 G 爬牆']);
	expect(getHelp(parts, true)).toEqual(['靠近按「咬」', '遠一點按「舌頭」', '關著的門可撞開', '靠牆按住「爬」']);
});
