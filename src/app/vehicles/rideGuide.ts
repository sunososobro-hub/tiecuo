// The road ahead of who rides, and the help with it (#1408). Both are partmoor's `bends`; here it gets this game's roads
// (not in partmoorLocal.ts, so not in the first download: RideSystem fetches it together with this file)
import {DriveInput, DriveState, VehicleSpec} from "./drive";
import {BendView, getHelp, getSign, HelpLevel, RideHelp} from "~/lib/game/rideHelp";
import type {RoadLine} from "~/lib/game/traffic";

/** The road is looked up anew every so many seconds: in between one is only found on it */
const TraceEvery = 0.2;
const Rad = Math.PI / 180;
/** The camera goes no farther beside the road than this, metres; one farther off than the second looks from somewhere else */
const CameraOut = -0.3;
const CameraReach = 4;

export default class RideGuide {
	public level: HelpLevel = 'hard';
	public sign: BendView | null = null;
	private road: PartmoorRoadAhead | null = null;
	private isOn: boolean = false;
	private wait: number = 0;
	private readonly help = Partmoor.createRideHelp();

	/** @param getRoads the middle lines around */
	public constructor(private readonly getRoads: () => readonly RoadLine[], private readonly scale: number) {
	}

	/** It brakes by itself now, 0 to 1 */
	public get slowing(): number {
		return this.help.slowing;
	}

	/** Once a frame, before the vehicle moves. @returns what it is told to do in the place of `input` */
	public step(input: DriveInput, state: DriveState, spec: VehicleSpec, seconds: number): DriveInput {
		this.wait -= seconds;

		if (this.wait <= 0 || !this.road) {
			this.wait = TraceEvery;
			this.road = Partmoor.traceRoad(this.getRoads(), state.x, state.z, state.heading, {scale: this.scale});
		}

		const place = this.road && Partmoor.findOnRoad(this.road, state.x, state.z, state.heading);
		const isOnIt = place && Math.abs(place.askew) < 1.2 && Math.abs(place.aside) < place.half + 4;

		this.isOn = place !== null && Math.abs(place.aside) < place.half;

		if (this.level === 'hard') {
			this.sign = null;
			this.help.slowing = 0;

			return input;
		}

		const {signHold, signBelow, signTurn} = RideHelp;
		// for the middle of the road: the number does not change with the place on it
		const bend = isOnIt ? Partmoor.getNextBend(this.road, {...place, aside: 0}, {hold: signHold, below: signBelow / 3.6, least: signTurn * Rad}) : null;

		this.sign = getSign(this.level, bend, state.speed, this.sign);

		const how = getHelp(this.level);

		if (!how) {
			this.help.slowing = 0;

			return input;
		}

		return Partmoor.helpRide(this.help, input, state, spec, this.road, place, how, seconds);
	}

	/** The nearest place over the road for a camera at (x, z), while the wheels are on it */
	public keepCamera(x: number, z: number): [number, number] {
		const place = this.isOn && Partmoor.findOnRoad(this.road, x, z, 0);

		if (!place) {
			return [x, z];
		}

		const over = Math.abs(place.aside) - (place.half + CameraOut);

		if (over <= 0 || over > CameraReach) {
			return [x, z];
		}

		const way = this.road.ways[Math.min(this.road.ways.length - 1, Math.round(place.at / this.road.every))];
		const back = over * Math.sign(place.aside) * this.scale;

		// right of somebody heading h is (-cos h, sin h)
		return [x + Math.cos(way) * back, z - Math.sin(way) * back];
	}
}
