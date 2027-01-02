jest.mock('three/webgpu', () => {
	const three = jest.requireActual('three');

	return {...three, MeshStandardNodeMaterial: three.MeshStandardMaterial};
}, {virtual: true});
jest.mock('~/app/systems/ControlsSystem', () => ({__esModule: true, default: class ControlsSystem {}}));
jest.mock('~/app/systems/RideSystem', () => ({__esModule: true, default: class RideSystem {}}));
jest.mock('~/app/three/carShell', () => {
	const {Group} = jest.requireActual('three');

	return {__esModule: true, default: class { public group: any = new Group(); public show(): void { return; } }};
});
jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {loadRemote: jest.fn(), getSockets: (): object => ({})}}));
import * as fs from 'fs';
import * as THREE from 'three/webgpu';
import ControlsSystem from "~/app/systems/ControlsSystem";
import ModelLibrary from "~/app/world/ModelLibrary";
import createCockpit from "~/app/three/cockpit";
import weather from "~/app/world/weather/Weather";

// The whole inside of the car as the game hangs it, with a file of the library and with others in its place (#1467)

type Point = InstanceType<typeof THREE.Vector3>;

const Width = 1.7;
const ride = {
	state: {heading: 0, steer: 0}, spec: {lean: 0, width: Width, eye: {left: 0.38, up: 1.2, forward: -0.1}}
};
const light = {color: new THREE.Color(), intensity: 1, groundColor: new THREE.Color(), position: new THREE.Vector3(), target: {position: new THREE.Vector3()}};

/** The bundled file, with its JSON changed */
function change(edit: (gltf: any) => void = (): void => undefined): ArrayBuffer {
	const data = fs.readFileSync('src/resources/library/offroad_cockpit.glb');
	const size = data.readUInt32LE(12);
	const gltf = JSON.parse(data.subarray(20, 20 + size).toString());

	edit(gltf);

	const text = Buffer.from(JSON.stringify(gltf));
	const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, ' ')]);
	const head = Buffer.from(data.subarray(0, 20));

	head.writeUInt32LE(20 + json.length + data.length - 20 - size, 8);
	head.writeUInt32LE(json.length, 12);

	return new Uint8Array(Buffer.concat([head, json, data.subarray(20 + size)])).buffer;
}

/** @returns where the corners of a node are from the driver's eyes, as drawn */
async function open(file: ArrayBuffer): Promise<(node: string, steer?: number) => Point[]> {
	let scene: any = null;
	const camera = new THREE.PerspectiveCamera();
	const part = createCockpit({
		systemManager: {getSystem: (system: unknown): unknown => system === ControlsSystem ? {ride, isThirdPerson: false} : {driven: null}},
		camera, sun: light, skyLight: light, mapShare: 0,
		renderer: {clearDepth: (): void => undefined, render: (shown: any): void => void (scene = shown)}
	} as any);

	(ModelLibrary.loadRemote as jest.Mock).mockResolvedValue(file);
	part.update(0);
	part.draw();
	// the pictures of every part
	await new Promise(resolve => setTimeout(resolve, 200));

	return (node, steer = 0) => {
		const points: Point[] = [];

		ride.state.steer = steer;
		part.update(0.5);
		scene.updateMatrixWorld(true);
		scene.traverse((mesh: any) => {
			if (mesh.isMesh && mesh.name === node) {
				const {position} = mesh.geometry.attributes;

				for (const i of mesh.geometry.index.array) {
					points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
				}
			}
		});

		return points;
	};
}

/** What is far from the line, and how far along and from it that gets */
function measure(points: Point[], at: Point, axis: Point): {off: number; near: number; far: number} {
	const arms = points.map(p => p.clone().sub(at));
	const reach = arms.map(p => p.clone().addScaledVector(axis, -p.dot(axis)).length());
	const rim = arms.filter((_, i) => reach[i] > 0.17);

	return {off: Math.max(...rim.map(p => Math.abs(p.dot(axis)))), near: Math.min(...reach), far: Math.max(...reach)};
}

beforeAll(() => {
	(globalThis as any).createImageBitmap = async (): Promise<object> => ({});
	weather.state.rain = 0;
});

test('another cockpit, its wheel elsewhere and at another angle: nothing here changes, and it turns about its own axis', async () => {
	const Tilt = 0.4;
	const middle = [0.3, 1.02, 0.16];
	const eye = [0.3, 1.5, -0.4];
	const width = 2;
	const turned = new THREE.Vector3(0, 0.4695, -0.8829).normalize().applyAxisAngle(new THREE.Vector3(1, 0, 0), Tilt);
	const corners = await open(change(({nodes}) => {
		const wheel = nodes.find(({name}: any) => name === 'steering_wheel');

		wheel.translation = middle;
		wheel.rotation = [Math.sin(Tilt / 2), 0, 0, Math.cos(Tilt / 2)];
		Object.assign(nodes[0].extras.sockets, {
			view_driver: [eye, [eye[0], eye[1], eye[2] + 1]],
			steer_axis: [middle, middle.map((value, k) => value - turned.getComponent(k))],
			vehicle_footprint: [[-width / 2, 0, -2], [width / 2, 0, 2]]
		});
	}));
	const at = new THREE.Vector3((middle[0] - eye[0]) * Width / width, middle[1] - eye[1], middle[2] - eye[2]);
	const old = new THREE.Vector3(0, 0.4695, -0.8829).normalize();
	const straight = corners('steering_wheel');

	expect(straight.length).toBeGreaterThan(1000);

	for (const steer of [-1, -0.5, 0, 0.5, 1]) {
		const points = corners('steering_wheel', steer);
		const {off, far} = measure(points, at, turned);

		// the rim stays in its own plane, around its own middle, and round
		expect(off).toBeLessThan(0.022);
		expect(far).toBeLessThan(0.207);
		// it did turn, and that is not because any axis would do
		expect(Math.max(...points.map((p, i) => p.distanceTo(straight[i])))).toBeGreaterThanOrEqual(steer ? 0.15 : 0);
		expect(measure(points, at, old).off).toBeGreaterThan(0.05);
	}
});

test('a file without sockets, as all were: everything is where the one with them has it', async () => {
	const now = await open(change());
	const places = ['dash', 'steering_wheel', 'wiper_l', 'wiper_r'].map(node => now(node, 0.7));
	const before = await open(change(({nodes}) => {
		delete nodes[0].extras;
	}));

	['dash', 'steering_wheel', 'wiper_l', 'wiper_r'].forEach((node, k) => {
		const points = before(node, 0.7);

		expect(points.length).toBeGreaterThan(100);
		expect(points).toHaveLength(places[k].length);
		expect(Math.max(...points.map((p, i) => p.distanceTo(places[k][i])))).toBeLessThan(0.0005);
	});
});

test('in the rain each wiper sweeps about its own foot, along the glass', async () => {
	const corners = await open(change());
	const rest = corners('wiper_l');

	weather.state.rain = 1;

	const wiped = corners('wiper_l');
	const glass = new THREE.Vector3(0, 0.39, 0.92).normalize();
	const foot = new THREE.Vector3((0.4306 - 0.36) * Width / 1.85, 1.1888 - 1.43, 0.6237 + 0.65);

	weather.state.rain = 0;
	expect(Math.max(...wiped.map((p, i) => p.distanceTo(rest[i])))).toBeGreaterThan(0.1);
	// up, and no farther from the glass or the foot than it was. The car is narrower than the model, so nearly
	expect(Math.max(...wiped.map(({y}) => y))).toBeGreaterThan(Math.max(...rest.map(({y}) => y)) + 0.05);
	wiped.forEach((p, i) => expect(Math.abs(p.clone().sub(foot).dot(glass) - rest[i].clone().sub(foot).dot(glass))).toBeLessThan(0.001));
});
