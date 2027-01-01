// The traffic of real tiles (#1324): nobody drives against the traffic, through another one or off its lane, nobody comes or goes
// in sight, and there are about as many as before. The tiles are those of roadScan.test.ts, © OpenStreetMap contributors (ODbL)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const fs = jest.requireActual("fs");
		const file = `${__dirname}/../../../lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`;

		if (!fs.existsSync(file)) {
			return null;
		}

		const data = fs.readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import {unpackCarLanes} from "~/lib/game/carLanes";
import {isOverlapping} from "~/lib/game/footprint";
import LaneTraffic, {Track} from "~/lib/game/laneTraffic";
import {createLane, getFootprint, place, placeCar, Placed, unpackRoads, Vehicle} from "~/lib/game/traffic";
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {getGameParams} from "./gameHooks";

const Middle = 611.5 / 2;
const Step = 1 / 20;
const Seconds = 90;

type One = Placed & {track: Track; vehicle: Vehicle};

test.each([
	['Douliu', 54735, 28238], ['Yangmei, the test area', 54821, 28082], ['Luzhou', 54882, 28049], ['Taipei, a big junction', 54894, 28055]
])('%s', async (_, x, y) => {
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const reach = 180 * scale;
	const provider = new Tile3DFromVectorProvider({
		overpassEndpoint: '', heightPromise: async (at): Promise<Float64Array> => new Float64Array(at.length / 2), ...getGameParams(false)
	});
	const {roads, lanes} = await provider.getCollection({x, y, zoom: 16});
	const isSeen = (at: {x: number; z: number}): boolean => Math.hypot(at.x - Middle, at.z - Middle) < reach;
	const mapped = unpackRoads(roads).filter(({hasLanes}) => hasLanes);

	// each lane of the graph has been found on a road of the map: its kerb is where the road ends
	expect(unpackCarLanes(lanes, getMapmoor().unpackLaneGraph).lanes.every(({kerb}) => kerb > 0.7 && kerb < 15)).toBe(true);

	let seed = 7;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	const traffic = new LaneTraffic(getMapmoor(), random);
	const look = (): void => traffic.look([{lanes, x: 0, z: 0}], Middle, Middle, reach, scale, false, () => false);
	const get = (): One[] => traffic.near.flatMap(track => track.vehicles.map(vehicle => ({
		track, vehicle, ...(vehicle.type === 'car' ? placeCar : place)(track, vehicle, scale, false)
	})));

	look();

	const before = mapped.map(road => createLane(road, scale))
		.flatMap(lane => lane.vehicles.map(vehicle => place(lane, vehicle, scale, false))).filter(isSeen).length;
	const start = get().filter(isSeen).length;
	const waited = new Map<Vehicle, number>();
	const faults: string[] = [];
	const turns = new Set<string>();
	let last = new Map<Vehicle, One>();
	let sum = 0;

	for (let i = 0; i < Seconds / Step; i++) {
		if (i * Step % 1 === 0) {
			look();
		}

		traffic.drive(Step, scale, true, () => ({person: null, others: []}));

		const now = get();
		const next = new Map(now.map(one => [one.vehicle, one]));

		sum += now.filter(isSeen).length;

		for (const [vehicle, was] of last) {
			const is = next.get(vehicle);

			if (!is) {
				faults.push(...isSeen(was) ? [`gone in sight at ${was.x},${was.z}`] : []);
				continue;
			}

			const meters = Math.hypot(is.x - was.x, is.z - was.z) / scale;

			waited.set(vehicle, meters < 0.001 ? (waited.get(vehicle) ?? 0) + Step : 0);

			if (meters > 8 * Step * 1.5 + 0.05) {
				faults.push(`jumped ${meters} m at ${is.x},${is.z}`);
			}
		}

		for (const one of now) {
			if (one.track.way) {
				turns.add(one.track.way.turn);
			}

			if (!last.has(one.vehicle) && i > 0 && isSeen(one)) {
				faults.push(`came in sight at ${one.x},${one.z}`);
			}
		}

		// twice a second: nobody in another one. Oncoming ones pass each other on alleys of three meters, as they always did
		for (let a = 0; i % 10 === 0 && a < now.length; a++) {
			for (const other of now.slice(a + 1)) {
				if (
					Math.cos(now[a].heading - other.heading) > -0.5 &&
					isOverlapping(getFootprint(now[a].vehicle, now[a]), getFootprint(other.vehicle, other), scale)
				) {
					faults.push(`in each other at ${other.x},${other.z}`);
				}
			}
		}

		last = next;
	}

	// on the right hand side of every road with two ways
	for (const {x: px, z: pz, heading, track} of get()) {
		for (const {points, half, oneway} of track.way || track.isSmall ? [] : mapped) {
			for (let i = 1; !oneway && i < points.length; i++) {
				const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
				const length = Math.hypot(bx - ax, bz - az);
				const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
				const along = (px - ax) * dx + (pz - az) * dz;
				const right = -(px - ax - dx * along) * Math.cos(heading) + (pz - az - dz * along) * Math.sin(heading);

				if (Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading)) > 0.99 && along > 0 && along < length && Math.abs(right) < half && right < -0.3) {
					faults.push(`on the wrong side at ${px},${pz}`);
				}
			}
		}
	}

	expect(faults).toEqual([]);
	expect(Array.from(turns)).toEqual(expect.arrayContaining(['left', 'ahead', 'right']));
	// nobody stands for longer than two rounds of the lights
	expect(Math.max(...waited.values())).toBeLessThan(84);
	expect(start / before).toBeGreaterThan(0.75);
	expect(start / before).toBeLessThan(1.25);
	expect(sum / (Seconds / Step) / before).toBeGreaterThan(0.75);
	expect(sum / (Seconds / Step) / before).toBeLessThan(1.3);
}, 60000);
