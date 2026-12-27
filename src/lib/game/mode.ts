// The three ways to play, chosen on the home page (#532), and where each begins. The places are picked by hand, not
// worked out: nothing moves them out of a house or off the stairs of a station.

export type GameMode = 'zombie' | 'race' | 'relax';

// yaw: which way a new one looks, in degrees as in the address (0 without one)
export const StartPlaces: Record<GameMode, {lat: number; lon: number; yaw?: number}> = {
	// 蘆洲's busy street: shop signs, tin roofs and scooters are in sight at once, which by Taipei 101 they were not (#615)
	zombie: {lat: 25.08046, lon: 121.48010, yaw: 306},
	// 台7乙 at 三民, 復興 (owner 2026-12-27); the car is put on the nearest road
	race: {lat: 24.83440, lon: 121.33000},
	// 大安森林公園
	relax: {lat: 25.02990, lon: 121.53580}
};

/** Only the zombie game has dead, wounds, weapons and a save */
export const hasDead = (mode: GameMode): boolean => mode === 'zombie';
