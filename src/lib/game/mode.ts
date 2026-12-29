// The ways to play, chosen on the home page (#532), and where each begins. The places are picked by hand, not
// worked out: nothing moves them out of a house or off the stairs of a station.

export type GameMode = 'zombie' | 'infect' | 'race' | 'relax';

// yaw: which way a new one looks, in degrees as in the address (0 without one)
export const StartPlaces: Record<GameMode, {lat: number; lon: number; yaw?: number}> = {
	// on the quay of 南寮漁港 at 綠島, looking along it over the water (owner 2026-12-28, #655)
	zombie: {lat: 22.66045, lon: 121.47445, yaw: 190},
	// the first of the dead (#728): the same place, and it moves along with it
	get infect() {
		return StartPlaces.zombie;
	},
	// 台7乙 at 三民, 復興 (owner 2026-12-27); the car is put on the nearest road
	race: {lat: 24.83440, lon: 121.33000},
	// 大安森林公園
	relax: {lat: 25.02990, lon: 121.53580}
};

const UsualSpawn = {...StartPlaces.zombie};

/**
 * "spawn" of src/resources/config.json moves where the zombie game begins (#666). All three numbers, and in or around
 * Taiwan, or the place above stays. The object is changed in place: whoever was already given it sees the new one.
 */
export function applySpawn(raw?: unknown): void {
	const {lat, lon, yaw} = (raw ?? {}) as Partial<Record<'lat' | 'lon' | 'yaw', unknown>>;
	const within = (value: unknown, min: number, max: number): boolean =>
		typeof value === 'number' && value >= min && value <= max;
	const usable = within(lat, 20, 27) && within(lon, 116, 123) && within(yaw, 0, 360);

	Object.assign(StartPlaces.zombie, usable ? {lat, lon, yaw} : UsualSpawn);
}

/**
 * The survival game (「打殭屍」) has no way in from the home page for now (#775): hidden, not gone, its saves are
 * kept. `?survival` in the address brings the button and the kept games back
 */
export const showsSurvival = (search: string): boolean => new URLSearchParams(search).has('survival');

/** Only the zombie game has dead, wounds, weapons and a save */
export const hasDead = (mode: GameMode): boolean => mode === 'zombie';
