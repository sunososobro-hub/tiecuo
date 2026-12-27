// The three ways to play, chosen on the home page (#532), and where each begins. The places are picked by hand, not
// worked out: nothing moves them out of a house or off the stairs of a station.

export type GameMode = 'zombie' | 'race' | 'relax';

export const StartPlaces: Record<GameMode, {lat: number; lon: number}> = {
	// in the open on 市府路, west of Taipei 101, mid-block and away from the station's exits (owner 2026-12-27)
	zombie: {lat: 25.03400, lon: 121.56325},
	// 台7乙 at 三民, 復興 (owner 2026-12-27); the car is put on the nearest road
	race: {lat: 24.83440, lon: 121.33000},
	// 大安森林公園
	relax: {lat: 25.02990, lon: 121.53580}
};

/** Only the zombie game has dead, wounds, weapons and a save */
export const hasDead = (mode: GameMode): boolean => mode === 'zombie';
