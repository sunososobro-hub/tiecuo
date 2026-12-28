/** Meters: one burning car in a square this wide, so that they stand a stretch of road apart */
export const FireCell = 60;

/** 0 to 1, the same for the same place each time the game is started */
export function hashPlace(x: number, z: number): number {
	let h = Math.imul(Math.round(x), 374761393) ^ Math.imul(Math.round(z), 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);

	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Of the cars that stand about, those that burn (#591): one in each square that has any. `scale` of a car: map units in a meter */
export function chooseBurning<T extends {x: number; z: number; scale: number}>(cars: readonly T[]): T[] {
	const chosen: Map<string, T> = new Map();

	for (const car of cars) {
		const size = FireCell * car.scale;
		const key = `${Math.floor(car.x / size)},${Math.floor(car.z / size)}`;
		const other = chosen.get(key);

		if (!other || hashPlace(car.x, car.z) < hashPlace(other.x, other.z)) {
			chosen.set(key, car);
		}
	}

	return Array.from(chosen.values());
}
