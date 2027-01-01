// The score is the player's own bites (#868), through the game itself
import InfectionGame from "./InfectionGame";
import {Cries} from "../../../lib/game/heat";
import {createInfection} from "../../../lib/game/infection";

// what brings in styles and pictures, which jest does not read
jest.mock("../story/ActionDock", () => ({}));
jest.mock("./InfectHud", () => ({}));
jest.mock("./HunterEye", () => ({}));
jest.mock("../../ui/infection/IslandMap", () => ({}));

it('counts the player\'s bites, not the others\'', () => {
	const game = createInfection({x: 0, z: 0});
	const playing = Object.assign(Object.create(InfectionGame.prototype), {
		game, fresh: new Set(), finds: 0, parts: [], island: {time: 0}, me: {heading: 0},
		cries: new Cries(), near: {cellOf: (): number => 3}, body: {cry: (): void => {}}, hud: {say: (): void => {}},
		place: {controls: {playFight: (): void => {}, jolt: (): void => {}, playVoices: (): void => {}}, bleeding: [], getHeight: (): number => null}
	});

	playing.struck({x: 1, z: 1}, 1, false);
	expect(game.mine).toBe(0);
	// where it was lights up on the maps (#811)
	expect([...playing.cries.byCell(0).keys()]).toEqual([3]);
	playing.struck({x: 1, z: 1}, 1, true);
	expect(game.mine).toBe(1);
});
