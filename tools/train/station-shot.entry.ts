import * as THREE from 'three/webgpu';
import resourcesList from "~/resources/resources.json";
import ResourceLoader from "~/app/world/ResourceLoader";
import createFittings from "~/app/three/train/fittings";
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

	const train = {base: (): number => 0, state: {speed: 0}, middle: query.has('shut') ? -999 : frame.distance};
	const fittings = createFittings(scene, line, TrainConfig, train as any, (x, z) => ({x, z}), 1);
	/** Meters along the station, to the right of the line, over the platform; degrees to the right, and down */
	const look = ([along, right, up, turn, down]: number[]): void => {
		const [north, east] = [frame.north, frame.east];
		const at = new THREE.Vector3(frame.x + north * along - east * right, frame.floor + up, frame.z + east * along + north * right);
		const way = Math.atan2(east, north) + turn * Math.PI / 180;
		const tilt = down * Math.PI / 180;
		camera.position.copy(at);
		camera.lookAt(at.x + Math.cos(way) * Math.cos(tilt), at.y - Math.sin(tilt), at.z + Math.sin(way) * Math.cos(tilt));
	};

	(window as any).show = async (view: number[]): Promise<number[]> => {
		look(view);

		for (let i = 0; i < 20; i++) {
			fittings.update({x: frame.x, z: frame.z}, () => true, 0.1);
			await new Promise(resolve => setTimeout(resolve, 10));
		}

		await renderer.renderAsync(scene, camera);
		({triangles, drawCalls: draws} = renderer.info.render);

		return [draws, triangles];
	};
	(window as any).isReady = true;
}

run().catch(error => console.error(error));
