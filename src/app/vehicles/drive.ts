// Getting into a vehicle, driving it and getting out again (#309) is partmoor's `drive`; how big and fast this game's vehicles are is in specs.ts
import '../../../partmoor/drive/drive.js';

/** With what this game does on top of partmoor's numbers (driveFeel.ts) */
export type VehicleSpec = PartmoorVehicleSpec & {
	/** How much harder it pulls from standing, and the share of its pull that is gone at top speed. Left out: as every vehicle */
	launch?: number;
	fade?: number;
	/** Of a motorcycle's lean, the share the picture takes: through the rider's eyes, and from behind */
	horizon?: {eyes: number; behind: number};
	/** Seen from behind: the share of the rider's look into the bend that the picture takes */
	lookBehind?: number;
	/** Share of the grip that is left beside the road */
	offRoad?: number;
	/** Beside the road it slows down to this, m/s, and rolls out this hard, m/s² (#1408) */
	offSpeed?: number;
	offDrag?: number;
	/** Run into something this hard the rider comes off, m/s. Left out: `tuning.game.crashSpeed` */
	crashAt?: number;
};
export type Pose = PartmoorPose;
export type DriveState = PartmoorDriveState;
export type DriveInput = PartmoorDriveInput;
export type Depth = PartmoorDepth;
export type DriveCamera = PartmoorDriveCamera;
/** A two-wheeler without its rider, for `stepFallen` */
export type Fallen = {share: number; vx: number; vz: number};

export const {
	createDriveState, getVehiclePoint, getFootprint, stepDrive, getDistanceToVehicle, findVehicle, getExitSpot, getDriveInput,
	getDriverEye, getChaseCamera, getForwardYaw, createDriveCamera, stepDriveCamera, stepFallen
} = Partmoor;
