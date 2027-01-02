import type {Aim, View} from "~/app/photo/lens";
import type {SelfieSettings} from "./settings";

// Where the camera of a selfie is (#1405): who holds the phone has the place behind them in the picture

export interface SelfieAsk {
	/** How the phone has been turned since the start, radians: to the right, upwards */
	turn: {yaw: number; pitch: number};
	/** Downwards: how the person looked at the start, which counts as level */
	level: number;
	/** The figure of the game stands in the picture too: meters between it and the camera. 0: it does not */
	distance: number;
	/** Of the picture, from top to bottom, degrees */
	fov: number;
	feet: number;
	/** Mercator meters in a meter */
	scale: number;
	/** How much of the way there is, in meters, before a wall */
	room(x: number, z: number, distance: number): number;
	ground(x: number, z: number): number | null;
}

const MostPitch = 0.7;
const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

export function getSelfieAim(view: View, ask: SelfieAsk, settings: SelfieSettings): Aim {
	// in the seat of the train one sits with one's back to the window: what is behind is what one looked at
	const front = view.yaw + ask.turn.yaw;
	const yaw = view.isSeated ? front : front + Math.PI;
	const pitch = clamp(view.pitch - ask.level, MostPitch) - ask.turn.pitch;

	if (view.isSeated || ask.distance <= 0) {
		return {...view.eye, yaw, pitch, distance: 0};
	}

	const distance = ask.room(Math.cos(front), Math.sin(front), ask.distance);
	// the figure left in the picture, the person right: the camera goes that way
	const wide = 2 * distance * Math.tan(ask.fov * Math.PI / 360) * view.aspect;
	const aside = (0.5 - settings.figure) * wide;
	const x = view.eye.x + (Math.cos(front) * distance - Math.sin(yaw) * aside) * ask.scale;
	const z = view.eye.z + (Math.sin(front) * distance + Math.cos(yaw) * aside) * ask.scale;
	const y = Math.max(ask.feet + settings.height, (ask.ground(x, z) ?? ask.feet) + settings.clear);

	return {x, y, z, yaw, pitch: pitch + Math.atan2(y - ask.feet - settings.look, distance), distance};
}
