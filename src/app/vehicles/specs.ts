import {VehicleSpec} from "~/app/vehicles/drive";
import {CarKinds} from "~/lib/game/cars";
import {EngineKind} from "~/lib/game/engineSound";
import {Tuning} from "~/lib/game/tuning";
import type {Vehicle} from "~/lib/game/traffic";
import {CarCockpit} from "~/app/vehicles/cockpitMounts";

// How this game's vehicles drive, how heavy they feel (#529) and where one sits in them (#309). Every number is 估, a guess

type Feel = VehicleSpec['feel'];

/** What is the same for everything: the way back to straight after a slide, and how a bump is given back */
const Common: Feel = {align: 2.6, slope: 0.6, handbrakeBrake: 0.5, bounce: 0.35, scrape: 0.15, settle: 3.5};

const Feels: Record<'low' | 'tall' | 'truck' | 'bus' | 'scooter', Feel> = {
	// saloons, hatchbacks, coupes: quick to answer, slide early
	low: {...Common, response: 40, slip: 0.3, handbrakeGrip: 0.4, dive: 0.06, roll: 0.07, stiffness: 9, damping: 0.45, twist: 0.35, jolt: 0.09},
	// off-roaders, vans, pickups: higher, so they roll more and slide less
	tall: {...Common, response: 32, slip: 0.22, handbrakeGrip: 0.45, dive: 0.07, roll: 0.1, stiffness: 7.5, damping: 0.4, twist: 0.3, jolt: 0.08},
	truck: {...Common, response: 14, slip: 0.12, handbrakeGrip: 0.6, dive: 0.05, roll: 0.07, stiffness: 6, damping: 0.45, bounce: 0.2, twist: 0.2, jolt: 0.05},
	bus: {...Common, response: 10, slip: 0.08, handbrakeGrip: 0.65, dive: 0.03, roll: 0.06, stiffness: 5, damping: 0.45, bounce: 0.15, twist: 0.15, jolt: 0.03},
	// two wheels lean into the bend instead
	scooter: {...Common, response: 36, slip: 0.2, handbrakeGrip: 0.45, dive: 0.06, bank: 0.55, stiffness: 8, damping: 0.6, bounce: 0.3, twist: 0.3, jolt: 0.12}
};

/** The picture gets this much wider at full speed, degrees from top to bottom: from about 66 to 84 from side to side. It trails the turn too */
const Camera: VehicleSpec['camera'] = {wide: 14, lag: 0.24, maxLag: 0.5, shake: 0.28, shakeSpeed: 11, shakeSeconds: 0.45, look: 0.16, buzz: 0.004};
const HeavyCamera: VehicleSpec['camera'] = {...Camera, wide: 10, lag: 0.32};

const Scooter: VehicleSpec = {
	length: 1.9, width: 0.7, maxSpeed: 14, reverseSpeed: 1.5, acceleration: 5, braking: 9, drag: 1.6, turnRadius: 2, grip: 7.5,
	lean: 0.35, eye: {left: 0, up: 1.45, forward: -0.15}, chase: {back: 3.6, up: 1.5}, feel: Feels.scooter, camera: Camera
};

/** The motorcycle (#1335): `tuning.moto` of config.json, read when somebody gets on. It turns by leaning */
function getMotorcycle(): VehicleSpec {
	const moto = Tuning.moto;
	const tilt = moto.leanMost * Math.PI / 180;

	return {
		length: 2.1, width: 0.7, maxSpeed: moto.topSpeed, reverseSpeed: 1.5, acceleration: moto.pull, braking: moto.brake, drag: moto.coast,
		turnRadius: moto.bars, grip: moto.grip, lean: tilt, steerRate: moto.steerIn,
		eye: {left: 0, up: 1.4, forward: -0.1}, chase: {back: 3.9, up: 1.5},
		launch: moto.kick, fade: moto.topFade, offRoad: moto.offRoad, offSpeed: moto.offSpeed, offDrag: moto.offDrag, crashAt: moto.crashAt,
		horizon: {eyes: moto.horizonEyes, behind: moto.horizonBehind}, lookBehind: moto.lookBehind,
		feel: {
			...Common, response: 45, slip: 0.06, handbrakeGrip: 0.5, align: 3, stiffness: 8, damping: 0.6, bounce: 0.3, twist: 0.25, jolt: 0.1,
			tilt, tiltRate: moto.leanRate, tiltHeavy: moto.leanHeavy, rise: moto.standUp, circle: moto.brakeShare, steerBack: moto.steerBack,
			dive: moto.noseDown, lift: moto.noseUp
		},
		camera: {...Camera, wide: moto.wide, lag: 0.16, look: moto.lookIn, buzz: 0.003, rush: moto.tremble}
	};
}

/** Where the steering wheel of each body in the library is: up from the road and before the middle, meters. The eyes go by it,
 * so the inside and the body around it fit (#569). The pickup's body has none: 估 */
export const SteeringWheels: Record<string, [up: number, forward: number]> = {
	sedan_body: [0.89, 0.54], hatchback_body: [0.91, 0.46], citycar_body: [0.955, 0.56], sedan_90s_body: [0.85, 0.44],
	coupe_body: [0.783, 0.24], suv_small: [0.95, 0.37], suv_family: [1.05, 0.45], mpv: [1.02, 0.53], van_box: [1.085, 1.56],
	taxi_estate: [0.895, 0.31], police_car: [0.9, 0.44], ambulance: [1.13, 1.16], pickup_body: [1.25, 0.45]
};
function getCarEye(body: string): VehicleSpec['eye'] {
	const [up, forward] = SteeringWheels[body];
	// from the middle of the wheel to the eyes, as the cockpit has it; read each time: that may come after one has got in
	const fromWheel = (k: number): number => CarCockpit.eye[k] - CarCockpit.steering.at[k];

	return {
		left: 0.38,
		get up(): number {
			return up + fromWheel(1);
		},
		get forward(): number {
			return forward + fromWheel(2);
		}
	};
}

const Tall = ['suv_small', 'suv_family', 'mpv', 'van_box', 'pickup_body', 'ambulance'];

/** Same vehicle classes as the driving specs; large trucks and buses use the heavy engine. */
export function getVehicleEngineKind(type: Vehicle['type'], kind: number): EngineKind {
	if (type !== 'car') {
		return type;
	}

	const {body} = CarKinds[kind];

	return body === 'bus_city' || body === 'coach' || body.startsWith('truck_') || body === 'fire_engine' ? 'truck' : 'car';
}

/** @param kind of a car: index in `CarKinds` */
export default function getVehicleSpec(type: Vehicle['type'], kind: number): VehicleSpec {
	if (type === 'moto') {
		return getMotorcycle();
	}

	if (type === 'scooter') {
		return Scooter;
	}

	const car = CarKinds[kind];
	const {body, length} = car;
	const isBus = body === 'bus_city' || body === 'coach';
	// high cabs at the very front
	const isTruck = body.startsWith('truck_') || body === 'fire_engine';
	const isBig = getVehicleEngineKind(type, kind) === 'truck';

	return {
		// read each time: the model may say its size after one has got in (#525)
		get length(): number {
			return car.length;
		},
		get width(): number {
			return car.width;
		},
		maxSpeed: isBig ? 13 : 17,
		reverseSpeed: 4,
		acceleration: isBig ? 2.5 : 4.5,
		braking: isBig ? 7 : 10,
		drag: 1.6,
		turnRadius: Math.max(4.5, length * 0.85),
		grip: isBig ? 4 : 6.5,
		lean: 0,
		eye: isBus ? {left: 0.65, up: 2.3, forward: length / 2 - 0.9} :
			isTruck ? {left: 0.45, up: 2, forward: length / 2 - 1.1} :
				getCarEye(body),
		chase: {back: length + 3.5, up: isBig ? 3.4 : 1.9},
		feel: isBus ? Feels.bus : isTruck ? Feels.truck : Tall.includes(body) ? Feels.tall : Feels.low,
		camera: isBig ? HeavyCamera : Camera
	};
}
