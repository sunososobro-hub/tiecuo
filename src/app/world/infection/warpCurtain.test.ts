// The curtain over a jump goes up whatever happens (#908)
import Warp from "./Warp";
import {createBody, InfectionBody} from "./parts";
import {createInfection} from "../../../lib/game/infection";

const lift = jest.fn();
const step = jest.fn();
jest.mock("../story/ActionDock", () => ({__esModule: true, default: (): object => ({
	show: (_key: string, _label: string, run: () => void): void => {
		press = run;
	},
	rest: (): void => {},
	hide: (): void => {}
})}));
jest.mock("../../ui/infection/Curtain", () => ({dropCurtain: (): object => ({lift, step})}));
jest.mock("./near", () => ({}));
jest.mock("./HunterEye", () => ({}));

let press: () => void;

const setOut = (): {body: InfectionBody; said: string[]; teleport: jest.Mock; frame: (x: number) => void} => {
	const said: string[] = [];
	const teleport = jest.fn();
	const controls = {teleport, stepTo: jest.fn(), turnView: jest.fn(), walkYaw: 0, walkPitch: 0} as any;
	const body = createBody();
	const warp = new Warp({
		body, say: (text: string) => said.push(text), place: {controls, getLanes: (): object[] => [], isMapBuilt: (): boolean => false}
	} as any);
	const near = {count: (): {live: number[]; dead: number[]} => ({live: [1], dead: [0]}), clear: (): void => {}} as any;
	const game = createInfection({x: 0, z: 0});
	const world = {scale: 1} as any;
	const frame = (x: number): void => warp.update({game, near, hunter: {x, z: 0}, world, seconds: 0.1, isRiding: false, isReady: true} as any);

	frame(0);
	press();
	frame(0);

	return {body, said, teleport, frame};
};

beforeEach(() => {
	jest.useFakeTimers();
	lift.mockClear();
});

it('takes one back and says why when the other end never comes', () => {
	const {body, said, teleport, frame} = setOut();

	jest.advanceTimersByTime(45000);
	expect(teleport).toHaveBeenLastCalledWith(0, 0);
	frame(0);
	expect(body.isGoing()).toBe(false);
	expect(lift).toHaveBeenCalledTimes(1);
	expect(said[0]).toContain('載不下來');
});

it('does not stay when no frame is played on the way back either', () => {
	const {body} = setOut();

	jest.advanceTimersByTime(60000);
	expect(body.isGoing()).toBe(false);
	expect(lift).toHaveBeenCalledTimes(1);
});
