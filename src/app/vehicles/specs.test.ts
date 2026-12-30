import getVehicleSpec, {getVehicleEngineKind, SteeringWheels} from "~/app/vehicles/specs";
import {CarKinds} from "~/lib/game/cars";

test('every small car has its eyes behind its own steering wheel (#569)', () => {
	CarKinds.forEach(({body, width, length}, kind) => {
		if (getVehicleEngineKind('car', kind) === 'truck') {
			return;
		}

		const {eye} = getVehicleSpec('car', kind);
		const [up, forward] = SteeringWheels[body];

		expect(eye.left).toBeLessThan(width / 2);
		expect(eye.up).toBeGreaterThan(up);
		expect(eye.forward).toBeLessThan(forward);
		expect(Math.abs(eye.forward)).toBeLessThan(length / 2);
	});
});
