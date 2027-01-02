// The grey day and the night of the map's light (#524), `tuning.light` of config.json: `dayHeights`, `overcast`, `night`. A look can change any of
// them. The usual numbers are what the picture always was. docs/tuning.md

export interface SkyLook {
	/** Height of the sun in degrees where the day starts to come and where it is all there */
	dayHeights: [number, number];
	/** partmoor `outdoor`'s `overcast` by its names; `rises`: the usual grey sky comes between these heights of the sun (#534) */
	overcast: {clouds: number; sky: number; rainSky: number; grey: number; fill: number; exposure: number; day: [number, number]; rises: [number, number]};
	/** `lift`: times the exposure at night; `moonColor`: moonlight on what faces it; `fill`: share of partmoor's light from all around that is left, by height of the sun */
	night: {lift: number; moonColor: number[]; fill: Record<string, number>};
}

/** [usual, least, most] */
export const OvercastRanges = {
	// how cloudy the usual day is, and from how many clouds on the grey day is all there
	clouds: [0.85, 0.01, 1],
	sky: [1.8, 0, 4],
	// the sky of the heaviest rain: wet roads mirror it, and under the usual one they would be white (#1298)
	rainSky: [0.75, 0, 4],
	grey: [0.7, 0, 1],
	fill: [1, 0, 3],
	exposure: [1, 0.25, 2]
};
/** 估（#534）：a phone outdoors must still show the road at night */
const NightLift = [1.4, 0.5, 3];
const MoonColor = [0.25, 0.34, 0.54];
/** After sunset it has to get dark, not only blue (#296). By height of the sun, the rows of partmoor's table */
const NightFill: Record<string, number> = {'-3': 0.7, '-8': 0.42, '-14': 0.36};
const DayHeights: [number, number] = [-6, 4];
/** The overcast leaves the low sun alone: the evening is orange and its shadows long (#534) */
const Rises: [number, number] = [8, 36];

const number = ([usual, least, most]: number[], value: unknown): number =>
	typeof value === 'number' && value >= least && value <= most ? value : usual;

/** Two heights of the sun, the lower one first */
function heights(usual: [number, number], value: unknown): [number, number] {
	const fits = Array.isArray(value) && value.length === 2 && value.every(n => Number.isFinite(n) && n >= -30 && n <= 90) && value[0] < value[1];

	return [...(fits ? value as number[] : usual)] as [number, number];
}

export function takeSky(raw: unknown): SkyLook {
	const light = (raw as any)?.light;
	const dayHeights = heights(DayHeights, light?.dayHeights);
	const grey = Object.fromEntries(Object.entries(OvercastRanges).map(([name, range]) => [name, number(range, light?.overcast?.[name])]));
	const moon = light?.night?.moonColor;
	const moonFits = Array.isArray(moon) && moon.length === 3 && moon.every(n => Number.isFinite(n) && n >= 0 && n <= 3);
	// partmoor's rows below the horizon, and 2: a row without a number is left as partmoor has it
	const fill = Object.fromEntries(['45', '20', '8', '2', '-3', '-8', '-14']
		.map(height => [height, number([NightFill[height] ?? 1, 0, 3], light?.night?.fill?.[height])]));

	return {
		dayHeights,
		overcast: {...grey as Record<keyof typeof OvercastRanges, number>, day: dayHeights, rises: heights(Rises, light?.overcast?.rises)},
		night: {lift: number(NightLift, light?.night?.lift), moonColor: [...(moonFits ? moon : MoonColor)], fill}
	};
}
