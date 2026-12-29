import {AircraftPartType} from "~/app/vehicles/aircraft/Aircraft";

export const AircraftPartTextures: Record<AircraftPartType, number> = {
	[AircraftPartType.B777Body]: 0,
	[AircraftPartType.A321Body]: 1,
	[AircraftPartType.Cessna208Body]: 2,
	[AircraftPartType.ERJ135Body]: 3,
	[AircraftPartType.HelicopterBody]: 4,
	[AircraftPartType.HelicopterRotorStatic]: 5,
	[AircraftPartType.HelicopterTailRotorStatic]: 5,
	[AircraftPartType.HelicopterRotorSpinning]: 5,
	[AircraftPartType.HelicopterTailRotorSpinning]: 5
};
