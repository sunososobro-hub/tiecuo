import {VehicleSpec} from "~/app/vehicles/drive/drive";
import {CarKinds} from "~/lib/game/cars";

// How this game's vehicles drive and where one sits in them (#309). Speeds, turns and seats are all 估, guesses

const Scooter: VehicleSpec = {
	length: 1.9, width: 0.7, maxSpeed: 14, reverseSpeed: 1.5, acceleration: 5, braking: 9, drag: 1.6, turnRadius: 2, grip: 7,
	lean: 0.35, eye: {left: 0, up: 1.45, forward: -0.15}, chase: {back: 3.6, up: 1.5}
};

/** @param kind of a car: index in `CarKinds` */
export default function getVehicleSpec(type: 'car' | 'scooter', kind: number): VehicleSpec {
	if (type === 'scooter') {
		return Scooter;
	}

	const {body, length, width} = CarKinds[kind];
	const isBus = body === 'bus_city' || body === 'coach';
	// high cabs at the very front
	const isTruck = body.startsWith('truck_') || body === 'fire_engine';
	const isBig = isBus || isTruck;

	return {
		length, width,
		maxSpeed: isBig ? 13 : 17,
		reverseSpeed: 4,
		acceleration: isBig ? 2.5 : 4.5,
		braking: isBig ? 7 : 10,
		drag: 1.6,
		turnRadius: Math.max(4.5, length * 0.85),
		grip: isBig ? 4 : 6,
		lean: 0,
		eye: isBus ? {left: 0.65, up: 2.3, forward: length / 2 - 0.9} :
			isTruck ? {left: 0.45, up: 2, forward: length / 2 - 1.1} :
				{left: 0.38, up: 1.25, forward: 0.1},
		chase: {back: length + 3.5, up: isBig ? 3.4 : 1.9}
	};
}
