jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
import * as fs from 'fs';
import * as THREE from 'three/webgpu';
import parseGLB from "~/app/objects/models/parseGLB";
import {poseWheel} from "~/app/three/steeringWheel";
import {applyCockpitSockets, CarCockpit} from "~/app/vehicles/cockpitMounts";

const file = parseGLB(new Uint8Array(fs.readFileSync('src/resources/library/offroad_cockpit.glb')).buffer);

applyCockpitSockets(CarCockpit, file.sockets);

const WheelMiddle = new THREE.Vector3(...CarCockpit.steering.at);
const WheelAxis = new THREE.Vector3(...CarCockpit.steering.axis);
const Locks = [-1, -0.5, 0, 0.5, 1];

type Point = InstanceType<typeof THREE.Vector3>;

/** The wheel of the bundled copy, its middle at 0, as cockpit.ts hangs it */
function readWheel(): Point[] {
	const points: Point[] = [];

	for (const {node, start, count} of file.parts) {
		if (node === 'steering_wheel') {
			for (const i of file.indices.slice(start, start + count)) {
				points.push(new THREE.Vector3().fromArray(file.position, i * 3).sub(WheelMiddle));
			}
		}
	}

	return points;
}

const wheel = readWheel();
/** The rim: what is far from the hub */
const rim = wheel.filter(p => p.clone().addScaledVector(WheelAxis, -p.dot(WheelAxis)).length() > 0.17);

/** The rim as the driver sees it, from his eyes */
function pose(steer: number, across: number): {points: Point[]; middle: Point} {
	const group = new THREE.Object3D();

	poseWheel(group, steer, across, CarCockpit);
	group.updateMatrixWorld(true);

	return {points: rim.map(p => p.clone().applyMatrix4(group.matrixWorld)), middle: group.position.clone()};
}

test('the model faces the driver, and the axis is that of its rim', () => {
	expect(rim.length).toBeGreaterThan(1000);

	const top = rim.reduce((a, b) => (b.y > a.y ? b : a));
	const bottom = rim.reduce((a, b) => (b.y < a.y ? b : a));

	// the nose is +z: the top is farther from the driver
	expect(top.z - bottom.z).toBeGreaterThan(0.1);
	// a flat rim lies within its own thickness of the plane the axis stands on
	expect(Math.max(...rim.map(p => Math.abs(p.dot(WheelAxis))))).toBeLessThan(0.022);
});

test.each([1, 0.8, 1.1])('turned to either lock the rim stays in its plane, round and in its place, in a car %s as wide', across => {
	const straight = pose(0, across).middle;

	expect(straight.x).toBeCloseTo(0);

	for (const steer of Locks) {
		const {points, middle} = pose(steer, across);
		const arms = points.map(p => p.sub(middle));
		const far = arms.map(p => p.clone().addScaledVector(WheelAxis, -p.dot(WheelAxis)).length());

		expect(middle.distanceTo(straight)).toBeCloseTo(0);
		expect(Math.max(...arms.map(p => Math.abs(p.dot(WheelAxis))))).toBeLessThan(0.022);
		expect(Math.max(...far)).toBeLessThan(0.207);
		expect(Math.min(...far)).toBeGreaterThan(0.169);
	}
});

test('steering to the right takes the top of the rim to the right', () => {
	const top = new THREE.Vector3(0, 0.8829, 0.4695).multiplyScalar(0.19);
	const group = new THREE.Object3D();
	const turned = (steer: number): Point => {
		poseWheel(group, steer, 1, CarCockpit);

		return top.clone().applyQuaternion(group.quaternion);
	};

	// the driver's left is +x
	expect(turned(0.3).x).toBeLessThan(-0.05);
	expect(turned(-0.3).x).toBeGreaterThan(0.05);
});
