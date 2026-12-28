// Getting into a vehicle, driving it and getting out again (#309) is partmoor's `drive`; how big and fast this game's vehicles are is in specs.ts
import '../../../partmoor/drive/drive.js';

export type VehicleSpec = PartmoorVehicleSpec;
export type Pose = PartmoorPose;
export type DriveState = PartmoorDriveState;
export type DriveInput = PartmoorDriveInput;
export type Depth = PartmoorDepth;
export type DriveCamera = PartmoorDriveCamera;

export const {
	createDriveState, getVehiclePoint, getFootprint, stepDrive, getDistanceToVehicle, findVehicle, getExitSpot, getDriveInput,
	getDriverEye, getChaseCamera, getForwardYaw, createDriveCamera, stepDriveCamera
} = Partmoor;
