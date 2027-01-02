import * as fs from 'fs';
import * as path from 'path';
import {closeHands, getMotorcyclePose, getRidingPose, Motorcycle, Scooter} from "./riderPose";
import '../../../../partmoor/actions/stills.js';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import simplify from "~/app/objects/models/simplify";
import {foldStand, paintScooter, ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";

const Parents = [-1, 0, 1, 0, 3, 4, 1, 6, 7, 0, 9, 10, 1, 12, 13];
/** Joints of one of partmoor's men, metres at 1.70 tall */
const Joints: [string, number, number, number][] = [
	['Root', 0, 0.003, 0], ['Chest', 0, 1.058, -0.029], ['Head', 0, 1.472, 0.005],
	['Thigh.L', -0.109, 0.892, -0.016], ['Shin.L', -0.127, 0.486, 0.018], ['Foot.L', -0.137, 0.069, 0.004],
	['UpperArm.L', -0.173, 1.328, 0.007], ['Forearm.L', -0.224, 1.088, 0.002], ['Grip.L', -0.266, 0.842, 0.017],
	['Thigh.R', 0.109, 0.892, -0.016], ['Shin.R', 0.127, 0.486, 0.018], ['Foot.R', 0.137, 0.069, 0.004],
	['UpperArm.R', 0.173, 1.328, 0.007], ['Forearm.R', 0.224, 1.088, 0.002], ['Grip.R', 0.266, 0.842, 0.017]
];

/** Bones with one point on every joint, and one in the palm and one at the finger tips of each hand */
function createPerson(tall: number): PartmoorPerson {
	const at = Joints.map(([, ...point]) => point);
	const extra: [number, number[]][] = [8, 14].flatMap((hand): [number, number[]][] => {
		const [x, y, z] = at[hand];

		return [[hand, [x, y - 0.07, z]], [hand, [x, y - 0.14, z]]];
	});
	const points = [...at.map((point, i): [number, number[]] => [i, point]), ...extra];

	return {
		sex: 'male', tall,
		mesh: {
			position: new Float32Array(points.flatMap(([, point]) => point)),
			normal: new Float32Array(points.flatMap(() => [0, 1, 0])),
			uv: new Float32Array(points.length * 2),
			color: new Float32Array(points.length * 3),
			joints: new Uint8Array(points.flatMap(([bone]) => [bone, 0, 0, 0])),
			weights: new Uint8Array(points.flatMap(() => [255, 0, 0, 0])),
			indices: new Uint32Array(0)
		},
		bones: Joints.map(([name], i) => ({
			name, parent: Parents[i], at: at[i],
			position: i === 0 ? at[i] : at[i].map((v, k) => v - at[Parents[i]][k])
		}))
	};
}

const readModel = (file: string): GLBGeometry => {
	const bytes = fs.readFileSync(path.join(__dirname, '../../../resources/models', file));

	return parseGLB(new Uint8Array(bytes).buffer);
};

describe('riding', () => {
	for (const metres of [1.51, 1.65, 1.8]) {
		test(`${metres} m tall: hands on the grips, feet on the floorboard, hips on the seat`, () => {
			const person = createPerson(metres / 1.7);
			const pose = getRidingPose(person);
			const {position} = Partmoor.bakePose({...person, mesh: {...person.mesh, position: closeHands(person)}}, pose.tracks);
			const point = (i: number): number[] => Array.from(position.subarray(i * 3, i * 3 + 3), v => v * person.tall);

			// the points added after the joints: palm and finger tips, left then right
			for (const [palm, tips, side] of [[15, 16, -1], [17, 18, 1]]) {
				const grip = [Scooter.grip[0] * side, Scooter.grip[1], Scooter.grip[2]];

				for (const i of [palm, tips]) {
					const [x, y, z] = point(i);
					const away = Math.hypot(y - grip[1], z - grip[2]);
					expect(Math.abs(x - grip[0])).toBeLessThan(0.03);
					expect(away).toBeGreaterThan(Scooter.gripRadius * 0.9);
					expect(away).toBeLessThan(0.06);
				}
			}

			for (const foot of [5, 11]) {
				const [x, y, z] = point(foot);
				expect(Math.abs(Math.abs(x) - Scooter.ankle[0])).toBeLessThan(0.005);
				expect(y - 0.069 * person.tall).toBeCloseTo(Scooter.floor, 2);
				expect(z).toBeCloseTo(Scooter.ankle[1], 2);
			}

			const [, hip, back] = point(9);
			expect(hip - Scooter.seatTop).toBeGreaterThan(0.04);
			expect(hip - Scooter.seatTop).toBeLessThan(0.1);
			// on the seat, not before it
			expect(back).toBeLessThan(-0.05);

			// knees behind the front shield
			expect(point(4)[2]).toBeLessThan(0.34);
		});
	}

	for (const metres of [1.6, 1.7, 1.8]) {
		for (const share of [0, 1, -1, -0.5]) {
			test(`${metres} m tall on a motorcycle, leaning ${share}: hands on the grips, feet on the pegs, the body over to that side (#1335)`, () => {
				const person = createPerson(metres / 1.7);
				const pose = getMotorcyclePose(person, share);
				const mesh = {...person.mesh, position: closeHands(person, Motorcycle)};
				const {position} = Partmoor.bakePose({...person, mesh}, pose.tracks);
				const point = (i: number): number[] => Array.from(position.subarray(i * 3, i * 3 + 3), v => v * person.tall);

				for (const [palm, tips, side] of [[15, 16, -1], [17, 18, 1]]) {
					for (const i of [palm, tips]) {
						const [x, y, z] = point(i);

						expect(Math.abs(x - Motorcycle.grip[0] * side)).toBeLessThan(0.03);
						expect(Math.hypot(y - Motorcycle.grip[1], z - Motorcycle.grip[2])).toBeLessThan(0.06);
					}
				}

				for (const [foot, side] of [[5, -1], [11, 1]]) {
					const [x, , z] = point(foot);

					expect(x).toBeCloseTo(Motorcycle.ankle[0] * side, 2);
					expect(z).toBeCloseTo(Motorcycle.ankle[1], 2);
				}

				// to the rider's right is -x
				const [chest] = point(1);

				expect(Math.sign(Math.round(chest * 100))).toBe(Math.sign(-share) + 0);
				// lying forward: the shoulders well before the hips
				expect(point(6)[2] - point(3)[2]).toBeGreaterThan(0.2);
			});
		}
	}
});

describe('scooter', () => {
	const scooter = readModel('scooter.glb');

	test('paint covers the body and leaves the tail light', () => {
		const white = paintScooter(scooter.color, 1);
		const red: number[] = [];

		for (let v = 0; v < white.length / 3; v++) {
			const [r, g, b] = white.subarray(v * 3, v * 3 + 3);

			if (r > 0.2 && g < r * 0.15 && b < r * 0.15) {
				red.push(v);
			}
		}

		expect(red.length).toBeGreaterThan(0);
		expect(red.every(v => scooter.position[v * 3 + 2] < -0.7)).toBe(true);
		expect(ScooterColors.length).toBe(6);
	});

	test('a ridden one has no stand on the road', () => {
		const indices = foldStand(scooter.position, scooter.indices);
		const removed = (scooter.indices.length - indices.length) / 3;
		expect(removed).toBeGreaterThan(5);
		expect(removed).toBeLessThan(40);
	});

	test('the far copy is much cheaper and as big', () => {
		const far = simplify(scooter, 0.1);
		expect(far.indices.length).toBeLessThan(scooter.indices.length * 0.6);
		const length = (p: Float32Array): number => {
			const z = Array.from(p).filter((_, i) => i % 3 === 2);

			return Math.max(...z) - Math.min(...z);
		};
		expect(length(far.position)).toBeGreaterThan(length(scooter.position) * 0.93);
	});
});
