// Where the sun and the moon of the game stand (#534), by the minutes of its clock. Not those of the real date: the
// evening of a new game is always the same long orange one. Angles as SunCalc gives them: the azimuth from the south,
// westwards positive. 估
export interface SkyAngles {
	azimuth: number;
	altitude: number;
}

/** [minutes, degrees above the ground] */
const Heights: [number, number][] = [
	[0, -45], [270, -14], [330, -5], [360, 1], [420, 9], [540, 34], [720, 60], [900, 38], [1020, 14], [1080, 5],
	[1110, -2], [1170, -12], [1260, -30], [1440, -45]
];
/** High enough to make out the road and whoever comes */
const MoonHeight = 40;

const toRadians = (degrees: number): number => degrees * Math.PI / 180;

export function getSun(minutes: number): SkyAngles {
	const at = (minutes % 1440 + 1440) % 1440;
	const next = Heights.findIndex(([m]) => m > at);
	const [m0, h0] = Heights[next - 1];
	const [m1, h1] = Heights[next];

	return {azimuth: (at / 1440 - 0.5) * Math.PI * 2, altitude: toRadians(h0 + (h1 - h0) * (at - m0) / (m1 - m0))};
}

export const getMoon = (minutes: number): SkyAngles => (
	{azimuth: getSun(minutes).azimuth + Math.PI, altitude: toRadians(MoonHeight)}
);
