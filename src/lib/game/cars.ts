// Which cars drive in Taiwan, and where (#261). Pure numbers: no drawing. The bodies and wheels are those of the library

/** How big a road is */
export enum RoadRank {
	/** Alleys and side streets: no buses */
	Lane,
	Street,
	Main
}

const StreetClasses = ['tertiary', 'tertiary_link'];
const MainClasses = ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link'];

export function getRoadRank(roadClass: string): RoadRank {
	return MainClasses.includes(roadClass) ? RoadRank.Main : StreetClasses.includes(roadClass) ? RoadRank.Street : RoadRank.Lane;
}

export interface Axle {
	/** One wheel, file name in the library */
	wheel: string;
	/** From the middle of the car: to the side, up, to the front. Meters */
	at: [number, number, number];
	/** Of the wheel */
	size?: number;
}

/** sRGB; the second one is for the band or the lower half of a bus */
export type Paint = [body: number, accent?: number];

export interface CarKind {
	/** File name in the library */
	body: string;
	/** 估：每一百輛裡有幾輛 */
	share: number;
	/** The smallest road it uses */
	from: RoadRank;
	length: number;
	width: number;
	front: Axle;
	rear: Axle;
	/** Any of these, all as likely */
	paints: Paint[];
}

// 估：台灣街上白、銀、灰、黑佔八成多
const White: Paint = [0xDCDDDA];
const Silver: Paint = [0xB4B8BB];
const Grey: Paint = [0x5C6166];
const Black: Paint = [0x16181B];
const Everyday: Paint[] = [
	White, White, White, White, White, Silver, Silver, Silver, Silver, Grey, Grey, Grey, Black, Black, Black,
	[0x7A1518], [0x1E3558], [0x6E6250]
];

const axle = (wheel: string, x: number, y: number, z: number, size?: number): Axle => ({wheel, at: [x, y, z], size});

/** One line for each body in `vehicles/cars` of the library. Sizes and wheels: `index.json` there */
export const CarKinds: CarKind[] = [
	{
		body: 'sedan_body', share: 24, from: RoadRank.Lane, length: 4.66, width: 1.8, paints: Everyday,
		front: axle('car_wheel_alloy', 0.785, 0.32, 1.4), rear: axle('car_wheel_alloy', 0.785, 0.32, -1.3)
	}, {
		body: 'hatchback_body', share: 14, from: RoadRank.Lane, length: 4.15, width: 1.8, paints: Everyday,
		front: axle('car_wheel_cap', 0.775, 0.32, 1.28), rear: axle('car_wheel_cap', 0.775, 0.32, -1.3)
	}, {
		body: 'suv_small', share: 16, from: RoadRank.Lane, length: 4.18, width: 1.8, paints: Everyday,
		front: axle('suv_wheel', 0.775, 0.335, 1.29), rear: axle('suv_wheel', 0.775, 0.335, -1.29)
	}, {
		body: 'suv_family', share: 14, from: RoadRank.Lane, length: 4.73, width: 1.86, paints: Everyday,
		front: axle('suv_wheel', 0.8, 0.365, 1.38, 1.09), rear: axle('suv_wheel', 0.8, 0.365, -1.38, 1.09)
	}, {
		body: 'mpv', share: 6, from: RoadRank.Lane, length: 4.8, width: 1.86, paints: [White, White, Silver, Grey, Black, Black],
		front: axle('suv_wheel', 0.79, 0.335, 1.46), rear: axle('suv_wheel', 0.79, 0.335, -1.46)
	}, {
		body: 'van_box', share: 6, from: RoadRank.Lane, length: 4.84, width: 1.7, paints: [White, White, White, Silver],
		front: axle('van_wheel', 0.735, 0.32, 1.42), rear: axle('van_wheel', 0.735, 0.32, -1.2)
	}, {
		body: 'taxi_estate', share: 6, from: RoadRank.Lane, length: 4.69, width: 1.8, paints: [[0xF2B200]],
		front: axle('suv_wheel', 0.75, 0.32, 1.36, 0.955), rear: axle('suv_wheel', 0.75, 0.32, -1.36, 0.955)
	}, {
		body: 'truck_flatbed', share: 9, from: RoadRank.Lane, length: 4.16, width: 1.6, paints: [[0x2A5FA5], [0x2A5FA5], White],
		front: axle('truck_wheel_small', 0.635, 0.29, 1.27), rear: axle('truck_wheel_small', 0.64, 0.29, -1.16)
	}, {
		body: 'bus_city', share: 2.5, from: RoadRank.Street, length: 11.92, width: 2.5,
		paints: [[0xDCDDDA, 0x1F8A7D], [0xDCDDDA, 0x2B62A8], [0xDCDDDA, 0xD9742B]],
		front: axle('service_wheel_large', 1.085, 0.478, 3.25), rear: axle('service_wheel_dual', 1.085, 0.478, -2.7)
	}, {
		body: 'coach', share: 1.5, from: RoadRank.Main, length: 12.22, width: 2.5,
		paints: [[0xDCDDDA, 0xB3242B], [0xDCDDDA, 0x24508F], [0xD9C38C, 0x7A4A1E]],
		front: axle('service_wheel_large', 1.085, 0.478, 3.3), rear: axle('service_wheel_dual', 1.085, 0.478, -3.05)
	}
];

/** @param random 0..1 @returns index in `CarKinds` */
export function pickCarKind(rank: RoadRank, random: number): number {
	const shares = CarKinds.map(({share, from}) => from <= rank ? share : 0);
	let rest = random * shares.reduce((sum, share) => sum + share, 0);

	return Math.max(0, shares.findIndex(share => (rest -= share) < 0));
}
