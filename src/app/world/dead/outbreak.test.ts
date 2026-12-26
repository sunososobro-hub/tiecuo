import Outbreak, {Around} from "./Outbreak";
import Crowd from "../people/Crowd";
import {createDead} from "../../../lib/game/dead";

const around = (over: Partial<Around> = {}): Around => ({
	x: 0, z: 0, scale: 1, seconds: 0.1, player: {moving: false, indoors: false}, night: false, light: null, day: 240,
	crowd: new Crowd(1, () => 0.5), isOut: () => true, allows: () => true, push: (x, z) => ({x, z}), ...over
});

it('one of the dead beside the player walks up and bites', () => {
	const outbreak = new Outbreak(1, () => 0.5);
	outbreak.herd.push(createDead(0, 2, 0, Math.PI));
	let bitten = false;

	for (let i = 0; i < 100 && !bitten; i++) {
		bitten = outbreak.update(around());
	}

	expect(bitten).toBe(true);
});
