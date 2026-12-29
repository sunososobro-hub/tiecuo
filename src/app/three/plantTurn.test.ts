import PlantTurn from "~/app/three/plantTurn";

describe('PlantTurn', () => {
	it('is over once its time is spent, and open again in the next frame', () => {
		let now = 100;
		const turn = new PlantTurn(8, () => now);

		turn.begin();
		expect(turn.isOver).toBe(false);
		now += 9;
		expect(turn.isOver).toBe(true);
		turn.begin();
		expect(turn.isOver).toBe(false);
	});

	it('never cuts a desktop short', () => {
		let now = 0;
		const turn = new PlantTurn(Infinity, () => now);

		turn.begin();
		now += 1e6;
		expect(turn.isOver).toBe(false);
		expect(turn.options).toEqual({});
	});
});
