import {Viewpoint} from "~/lib/game/streetView";
import {OverpassEndpoint} from "~/app/systems/TileLoadingSystem";
import type {DebugTools} from "~/app/systems/PeopleSystem";
import type {GroundInfo} from "~/app/three/ThreeRenderSystem";

export default interface UIActions {
	/** Stands there, or says in a sentence why not */
	goToLatLon: (lat: number, lon: number) => Promise<string | null>;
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
	/** ?debug (#458). null: no ground there */
	pickGround: (clientX: number, clientY: number) => GroundInfo | null;
	clearGroundPick: () => void;
	/** Whether a click on the ground shows its material */
	setGroundPicking: (isOn: boolean) => void;
	isGroundPicking: () => boolean;
	/** Where the player is and which way they face, degrees; null when looking at the whole map */
	getViewpoint: () => {lat: number; lon: number; heading: number} | null;
	/** The same with where the eyes look and how wide, for Street View (#577) */
	getStreetViewpoint: () => Viewpoint | null;
	/** Photo mode of the scenery (#1405): its code comes with the first time */
	openPhoto: (nameOf: (lat: number, lon: number) => Promise<string>) => void;
}