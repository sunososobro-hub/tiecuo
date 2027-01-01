import type {Ride} from "~/app/controls/FreeControlsNavigator";

/** What RideSystem needs of the scenery train (#1163): it is got into and out of with the same E as a car. Map units */
export interface TrainHandle {
	/** The ride that getting in from (x, z), feet at `y`, would begin; null when no car is beside */
	board(x: number, z: number, y: number): Ride | null;
	/** Stopped, and not in a tunnel */
	readonly canLeave: boolean;
	/** Where one stands after getting out, or null when there is nowhere */
	exit(): {x: number; z: number} | null;
	/** The line under the picture: speed, stations, keys */
	readonly words: string;
}
