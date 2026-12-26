import {OverpassEndpoint} from "~/app/systems/TileLoadingSystem";
import type {DebugTools} from "~/app/systems/PeopleSystem";

export default interface UIActions {
	updateRenderGraph: () => void;
	goToLatLon: (lat: number, lon: number) => void;
	goToState: (lat: number, lon: number, pitch: number, yaw: number, distance: number) => void;
	lookAtNorth: () => void;
	walkToLatLon: (lat: number, lon: number) => void;
	toggleFlight: () => void;
	toggleWalk: () => void;
	setFlightSpeed: (speed: number) => void;
	setFlightVerticalInput: (value: number) => void;
	toggleThirdPerson: () => void;
	setCrouchToggled: (value: boolean) => void;
	setTime: (time: number) => void;
	resetSettings: () => void;
	setOverpassEndpoints: (endpoints: OverpassEndpoint[]) => void;
	resetOverpassEndpoints: () => void;
	getControlsStateHash: () => string;
	/** What the test panel of ?debug can do; null until the game runs */
	getDebugTools: () => DebugTools | null;
	/** Where the player is and which way they face, degrees; null when looking at the whole map */
	getViewpoint: () => {lat: number; lon: number; heading: number} | null;
}