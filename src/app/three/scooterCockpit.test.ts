jest.mock('three/webgpu', () => {
	const three = jest.requireActual('three');

	return {...three, MeshStandardNodeMaterial: three.MeshStandardMaterial, MeshBasicNodeMaterial: three.MeshBasicMaterial};
}, {virtual: true});
jest.mock('three/tsl', () => {
	// whatever is asked of a shader gives another piece of shader
	const node: any = new Proxy((): void => undefined, {get: (_, key) => key === Symbol.toPrimitive ? (): number => 0 : node, apply: () => node});

	return new Proxy({}, {get: (_, key): unknown => key === '__esModule' ? true : node});
}, {virtual: true});
jest.mock('~/app/systems/ControlsSystem', () => ({__esModule: true, default: class ControlsSystem {}}));
jest.mock('~/app/systems/RideSystem', () => ({__esModule: true, default: class RideSystem {}}));
jest.mock('~/app/three/carShell', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/three/engineChoice', () => ({isPhone: (): boolean => false}));
jest.mock('~/app/menu/menuState', () => ({__esModule: true, default: {mode: 'survive'}}));
jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {loadRemote: jest.fn(), getSockets: (): object => ({})}}));
(globalThis as any).window = {matchMedia: (): object => ({matches: true})};
import * as fs from 'fs';
import * as THREE from 'three/webgpu';
import parseGLB from "~/app/objects/models/parseGLB";
import ControlsSystem from "~/app/systems/ControlsSystem";
import ModelLibrary from "~/app/world/ModelLibrary";

const read = (file: string): Buffer => fs.readFileSync(`src/resources/library/${file.split('/').pop()}`);
const Front = 'moto_cockpit.glb';

/** The front with other sockets */
function change(sockets: Record<string, number[][]>): ArrayBuffer {
	const data = read(Front);
	const size = data.readUInt32LE(12);
	const gltf = JSON.parse(data.subarray(20, 20 + size).toString());

	Object.assign(gltf.nodes[0].extras.sockets, sockets);

	const text = Buffer.from(JSON.stringify(gltf));
	const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, ' ')]);
	const head = Buffer.from(data.subarray(0, 20));

	head.writeUInt32LE(json.length + data.length - size, 8);
	head.writeUInt32LE(json.length, 12);

	return new Uint8Array(Buffer.concat([head, json, data.subarray(20 + size)])).buffer;
}

test('the handlebar turns about the line in the model, and the eyes are where it says: another front needs no change here', async () => {
	(globalThis as any).createImageBitmap = async (): Promise<object> => ({});

	const {default: createScooterCockpit} = await import('~/app/three/scooterCockpit');
	const [top, below, eye] = [[0, 1, 0.4], [0, 0.4, 0.2], [0, 1.2, -0.5]];
	const axis = new THREE.Vector3(0, 0.6, 0.2).normalize();
	const ride = {state: {heading: 0, steer: 1, speed: 0, lean: 0}, spec: {lean: 0.35}};
	const light = {color: new THREE.Color(), intensity: 1, groundColor: new THREE.Color(), position: new THREE.Vector3(), target: {position: new THREE.Vector3()}};
	const camera = new THREE.PerspectiveCamera(50, 1.5);
	const render = {drawCalls: 0};
	let scene: any = null;
	const part = createScooterCockpit({
		systemManager: {getSystem: (system: unknown): unknown => system === ControlsSystem ? {ride, isThirdPerson: false} : {driven: {vehicle: {type: 'scooter', kind: 0}}, revs: 0.5}},
		camera, sun: light, skyLight: light, mapShare: 0, sky: {horizon: {mul: (): object => ({})}, zenith: {}, ground: {mul: (): object => ({mul: (): object => ({})})}},
		renderer: {
			info: {render}, getScissorTest: (): boolean => false, getScissor: (area: object): object => area, setScissor: (): void => undefined,
			setScissorTest: (): void => undefined, clearDepth: (): void => undefined, render: (shown: any): void => {
				scene = shown;
				render.drawCalls += 1000;
			}
		}
	} as any);

	(ModelLibrary.loadRemote as jest.Mock).mockImplementation(async (file: string) => file.endsWith(Front) ?
		change({steer_axis: [top, below], view_driver: [eye, [0, 1.2, 0.5]]}) : new Uint8Array(read(file)).buffer);
	part.update(0);
	await new Promise(resolve => setTimeout(resolve, 500));
	part.update(0);
	part.draw();

	const mesh: any = scene.getObjectByName('handlebar');
	const bar = mesh.parent;

	expect(bar.position.toArray()).toEqual(top);
	expect(new THREE.Vector3(bar.quaternion.x, bar.quaternion.y, bar.quaternion.z).normalize().dot(axis)).toBeCloseTo(-1);
	expect(bar.parent.position.toArray().map((value: number) => value + 0)).toEqual([0, -1.2, 0.5]);

	// half the revs are half the scale: 0.128 m of it
	const needle: any = scene.getObjectByName('tach_bar');

	needle.geometry.computeBoundingBox();
	expect((needle.geometry.boundingBox.max.x - needle.geometry.boundingBox.min.x) * needle.scale.x).toBeCloseTo(0.064, 3);
});

test('the numbers that were written here are those the file has', () => {
	const {parts, indices, position} = parseGLB(new Uint8Array(read(Front)).buffer);
	const mirror = parts.find(({name}) => name === 'mirror');
	const heights = Array.from(indices.slice(mirror.start, mirror.start + mirror.count), i => position[i * 3 + 1]);
	const [foot, top] = [Math.min(...heights), Math.max(...heights)];

	expect(parts.find(({node}) => node === 'tach_bar').stretch[0]).toBeCloseTo(0.11, 6);
	expect(Math.abs((top + foot) / 2 - 1.0333)).toBeLessThan(0.001);
	expect(Math.abs((top - foot) / 2 - 0.034)).toBeLessThan(0.001);
});
