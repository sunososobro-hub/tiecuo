import '../../partmoor/ground.js';
import '../../partmoor/look/concrete.js';
import * as THREE from 'three/webgpu';
import resourcesList from "~/resources/resources.json";
import ResourceLoader from "~/app/world/ResourceLoader";
import createCars from "~/app/three/train/cars";
import createFittings from "~/app/three/train/fittings";
import TrainLine from "~/app/world/train/TrainLine";
import createLayer, {createLook} from "~/app/three/train/looks";
import createTracks from "~/app/three/train/tracks";
import {getStationFrames} from "~/lib/scenery/trainStations";
import {unpackShape} from "~/lib/scenery/trainSegments";
import {LineData, TrainConfig} from "~/lib/scenery/train";

/** One station of the scenery train, without the map: see station-shot.mjs */
async function run(): Promise<void> {
	const query = new URLSearchParams(location.search);
	const line: LineData = await (await fetch('/train/line.json')).json();
	const frame = getStationFrames(line).find(({name}) => name === query.get('station'));
	const renderer = new THREE.WebGPURenderer({antialias: true, forceWebGL: query.get('gpu') !== 'webgpu'});
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 900);
	const sun = new THREE.DirectionalLight(0xFFF3E0, 3);

	renderer.setSize(innerWidth, innerHeight);
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	document.body.append(renderer.domElement);
	await renderer.init();
	sun.position.set(-3, 5, 4);
	scene.background = new THREE.Color(0x9DB7CC);
	scene.add(sun, new THREE.HemisphereLight(0xE4EEFF, 0xA09888, 2.2));

	// of the textures of the map only those the line has
	ResourceLoader.addFromJSON(Object.fromEntries(Object.entries(resourcesList).filter(([name]) => line.materials.some(({texture}) => texture === name))) as any);
	await ResourceLoader.loadEssentials(() => undefined);

	const looks = line.materials.map(createLook);
	ResourceLoader.loadRemaining();
	const lay = createLayer(line);
	const tracks = createTracks();
	let triangles = 0;
	let draws = 0;

	for (const segment of line.segments) {
		const chunks = segment.chunks.filter(({from}) => from > frame.distance - 450 && from < frame.distance + 250);

		if (!chunks.length) {
			continue;
		}

		const packed = (await fetch(`/train/${segment.file}`)).body.pipeThrough(new (window as any).DecompressionStream('gzip'));
		const rows = new Int16Array(await new Response(packed).arrayBuffer());

		for (const chunk of chunks) {
			const group = new THREE.Group();
			group.position.set(chunk.x, 0, chunk.z);

			for (const [key, first, count] of chunk.groups) {
				const {shape} = unpackShape(rows, first, count, segment.base);
				const geometry = new THREE.BufferGeometry();
				geometry.setAttribute('position', new THREE.BufferAttribute(shape, 3));
				geometry.setAttribute('uv', new THREE.BufferAttribute(lay(line.materials[key], shape, chunk), 2));
				geometry.computeVertexNormals();
				looks[key].request();
				group.add(new THREE.Mesh(geometry, looks[key].material));
			}

			for (const {mesh} of tracks(chunk.tracks.map(run => ({run, ...unpackShape(rows, run[1], run[2], segment.base)})))) {
				mesh.geometry.computeVertexNormals();
				group.add(mesh);
			}

			scene.add(group);
		}
	}

	// the train stands at its mark, or with `at` so many meters farther along the line (#1327)
	const train = new TrainLine(THREE, line, TrainConfig, frame.name);
	train.refresh(() => -TrainConfig.lift);
	train.mayOpen = !query.has('shut');

	if (query.has('at')) {
		train.moveTo(frame.distance + train.length / 2 + Number(query.get('at')));
	}

	const toMap = (x: number, z: number): {x: number; z: number} => ({x, z});
	const fittings = createFittings(scene, line, TrainConfig, train, toMap, 1);
	// what the game gives to the cars, as far as they ask for it
	const cars = createCars({
		world: scene, camera, quality: {level: {houseReach: 1}}, warmup: {prepare: async (): Promise<void> => undefined}
	} as any, train, toMap, 1);
	/** Meters along the station, to the right of the line, over the platform; degrees to the right, and down */
	const look = ([along, right, up, turn, down]: number[]): void => {
		const [north, east] = [frame.north, frame.east];
		const at = new THREE.Vector3(frame.x + north * along - east * right, frame.floor + up, frame.z + east * along + north * right);
		const way = Math.atan2(east, north) + turn * Math.PI / 180;
		const tilt = down * Math.PI / 180;
		camera.position.copy(at);
		camera.lookAt(at.x + Math.cos(way) * Math.cos(tilt), at.y - Math.sin(tilt), at.z + Math.sin(way) * Math.cos(tilt));
	};

	/** From the seat, or past the windscreen; degrees to the left of it, and down */
	const sit = (isInFront: boolean, turn: number, down: number): void => {
		const at = isInFront ? train.getFront() : train.getSeat();
		const way = at.heading + (isInFront ? 0 : train.seatTurn) + turn * Math.PI / 180;
		const tilt = down * Math.PI / 180;
		camera.position.set(at.x, at.y, at.z);
		camera.lookAt(at.x + Math.sin(way) * Math.cos(tilt), at.y - Math.sin(tilt), at.z + Math.cos(way) * Math.cos(tilt));
	};

	(window as any).show = async (view: number[], from?: 'seat' | 'front'): Promise<number[]> => {
		if (from) {
			sit(from === 'front', view[0], view[1]);
		} else {
			look(view);
		}

		camera.updateMatrixWorld();

		for (let i = 0; i < 20; i++) {
			fittings.update({x: frame.x, z: frame.z}, () => true, 0.1);
			train.moveDoors(0.1);
			cars.expect();
			cars.update(!query.has('empty'), !!from);
			await new Promise(resolve => setTimeout(resolve, 10));
		}

		await renderer.renderAsync(scene, camera);
		({triangles, drawCalls: draws} = renderer.info.render);

		// ms of one frame, drawn to the last pixel: reading one back waits for it. Software drawing, so only good for before and after
		const {gl} = renderer.backend as any;
		const times: number[] = [];

		for (let i = 0; gl && query.has('time') && i < 9; i++) {
			const start = performance.now();
			await renderer.renderAsync(scene, camera);
			gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
			times.push(performance.now() - start);
		}

		return [draws, triangles, times.sort((a, b) => a - b)[times.length >> 1]];
	};
	(window as any).isReady = true;
}

run().catch(error => console.error(error));
