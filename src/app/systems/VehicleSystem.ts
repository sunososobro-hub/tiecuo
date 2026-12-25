import System from "../System";
import Vec2 from "~/lib/math/Vec2";
import Aircraft, {
	AircraftPart,
	AircraftPartType
} from "~/app/vehicles/aircraft/Aircraft";

/**
 * Aircraft on the map. Their data used to come from the `vehicles` endpoint of Streets GL;
 * that server is no longer asked (#80), so for now there are none. The render passes still
 * read `aircraftPartsBuffers`, which stays empty until another data source exists.
 */
export default class VehicleSystem extends System {
	public readonly aircraftMap: Map<string, Aircraft> = new Map();
	public aircraftPartsBuffers: Map<AircraftPartType, Float32Array> = new Map();

	public postInit(): void {

	}

	public update(deltaTime: number): void {

	}

	public updateBuffers(origin: Vec2): void {
		const combinedParts: Map<AircraftPartType, AircraftPart[]> = new Map();

		for (const aircraft of this.aircraftMap.values()) {
			const parts = aircraft.getParts();

			for (const part of parts) {
				if (!combinedParts.get(part.type)) {
					combinedParts.set(part.type, []);
				}

				combinedParts.get(part.type).push(part);
			}
		}

		this.aircraftPartsBuffers.clear();

		for (const [type, parts] of combinedParts.entries()) {
			this.aircraftPartsBuffers.set(type, VehicleSystem.getBufferFromAircraftParts(parts, origin));
		}
	}

	private static getBufferFromAircraftParts(parts: AircraftPart[], origin: Vec2): Float32Array {
		const buffer = new Float32Array(parts.length * 6);

		for (let i = 0; i < parts.length; i++) {
			const part = parts[i];

			buffer[i * 6] = part.position.x - origin.x;
			buffer[i * 6 + 1] = part.position.y;
			buffer[i * 6 + 2] = part.position.z - origin.y;
			buffer[i * 6 + 3] = part.rotation.x;
			buffer[i * 6 + 4] = part.rotation.y;
			buffer[i * 6 + 5] = part.rotation.z;
		}

		return buffer;
	}
}
