import * as fs from 'fs';
import * as path from 'path';
import {BikePieces, takeApart} from './motorcycleModel';
import {Motorcycle} from './riderPose';
import {CarLevel} from './carModels';
import parseGLB from '~/app/objects/models/parseGLB';

jest.mock('~/app/world/ModelLibrary', () => ({default: {}}));

const model = parseGLB(new Uint8Array(fs.readFileSync(path.join(__dirname, '../../../resources/library/sportbike_far.glb'))).buffer);

test('the motorcycle comes apart into what moves by itself, each around its own origin (#1335)', () => {
	const {pieces, pivots, steering} = takeApart(model, CarLevel.Mid);

	expect([...pieces.keys()]).toEqual(BikePieces);
	expect([...pieces.values()].reduce((sum, {indices}) => sum + indices.length, 0)).toBe(model.indices.length);

	for (const wheel of ['wheel_front', 'wheel_rear'] as const) {
		const {position} = pieces.get(wheel);
		const heights = Array.from(position).filter((_, i) => i % 3 === 1);

		// it stands on the road and turns without wobbling
		expect(Math.min(...heights)).toBeCloseTo(-pivots.get(wheel)[1], 1);
		expect(Math.max(...heights) + Math.min(...heights)).toBeCloseTo(0, 1);
	}

	// leaning back, as the fork does
	expect(steering.axis[1]).toBeGreaterThan(0.85);
	expect(steering.axis[2]).toBeLessThan(-0.3);
	expect(Math.hypot(...steering.axis)).toBeCloseTo(1);
	expect([...pieces.get('body').parts].map(({material}) => material.name)).toContain('Taillight');
});

test('far away it is one piece', () => {
	const {pieces} = takeApart(model, CarLevel.Far);

	expect([...pieces.keys()]).toEqual(['body']);
	expect(pieces.get('body').indices.length).toBe(model.indices.length);
});

test('the rider sits where the model has its mounts', () => {
	const {seat: [seat], grip_l: [grip], peg_l: [peg]} = model.sockets;

	expect(Motorcycle.seatTop).toBeCloseTo(seat[1], 2);
	Motorcycle.grip.forEach((value, k) => expect(value).toBeCloseTo(grip[k], 2));
	// the ball of the foot, a hand's width before the ankle, is on the peg
	expect(Math.abs(Motorcycle.ankle[0] - peg[0])).toBeLessThan(0.03);
	expect(Motorcycle.ankle[1] - peg[2]).toBeLessThan(-0.08);
	expect(Motorcycle.ankle[1] - peg[2]).toBeGreaterThan(-0.13);
	expect(Motorcycle.floor - peg[1]).toBeGreaterThan(0.01);
	expect(Motorcycle.floor - peg[1]).toBeLessThan(0.05);
});
