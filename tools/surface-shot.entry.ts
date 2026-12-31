import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import parseGLB from "~/app/objects/models/parseGLB";
import {getSurfaceAttributes, PreviewRoutes} from "~/app/surfaces/surfaceRoutes";
import {addSurface, loadSurfaceKit} from "~/app/three/surfaceKit";
import {createInstanceGeometry, setInstances} from "~/app/three/geometry";
import {InstanceStructure} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

/** The models with a route, close up and many times, with and without their surface. The same camera and light every time */
const Names = {water_tank: 'water_tank', water_tank_flat: 'water_tank_flat', steelFloorFrame: 'site_floor_frame', steelTop: 'site_top'};

async function run(): Promise<void> {
	const query = new URLSearchParams(location.search);
	const isOn = query.get('pbr') === 'test';
	const copies = +(query.get('copies') || 1);
	const renderer = new THREE.WebGPURenderer({antialias: true, forceWebGL: query.get('gpu') === 'webgl'});

	renderer.setSize(1200, 800);
	document.body.append(renderer.domElement);
	await renderer.init();
	await loadSurfaceKit();

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(30, 1.5, 0.1, 500);
	const sun = new THREE.DirectionalLight(0xFFFFFF, 2.5);

	sun.position.set(-3, 5, 4);
	scene.background = new THREE.Color(0x8899AA);
	scene.add(sun, new THREE.HemisphereLight(0xDDEEFF, 0x554433, 1.2));

	for (const [column, [name, file]] of Object.entries(Names).entries()) {
		const glb = parseGLB(await (await fetch(`/models/${file}.glb`)).arrayBuffer());
		const color = glb.color.map(x => Math.pow(x, 1 / 2.2));
		const surface = isOn ? getSurfaceAttributes(name, glb, PreviewRoutes) : undefined;
		const box = new THREE.Box3().setFromArray(glb.position as any);
		const size = box.getSize(new THREE.Vector3());
		const scale = 2.4 / Math.max(size.x, size.y, size.z);
		const places = new Float32Array(copies * 5);

		for (let i = 0; i < copies; i++) {
			places.set([(column - 1.5) * 2.8 + (i % 4) * 0.15, -box.min.y * scale, -Math.floor(i / 4) * 2.8, scale, 0.6], i * 5);
		}

		const geometry = createInstanceGeometry(
			{position: glb.position, normal: glb.normal, uv: new Float32Array(glb.position.length / 3 * 2), color, indices: glb.indices, boundingBox: null, surface},
			InstanceStructure.Generic, copies
		);
		setInstances(geometry, places);
		geometry.userData.buffer.clearUpdateRanges();

		const material = new THREE.MeshStandardNodeMaterial();
		const place = TSL.attribute('place', 'vec4');
		const turn = TSL.attribute('turn', 'float');
		const rotate = (v: any): any => TSL.vec3(
			TSL.cos(turn).mul(v.x).add(TSL.sin(turn).mul(v.z)), v.y, TSL.cos(turn).mul(v.z).sub(TSL.sin(turn).mul(v.x))
		);

		material.positionNode = rotate(TSL.positionGeometry).mul(place.w).add(place.xyz);
		material.normalNode = TSL.cameraViewMatrix.mul(TSL.vec4(TSL.varying(rotate(TSL.attribute('normal', 'vec3'))), 0)).xyz.normalize();
		material.roughnessNode = TSL.float(0.8);
		material.colorNode = TSL.vec4(TSL.varying(TSL.attribute('color', 'vec3')).pow(TSL.float(2.2)), 1);

		const mesh = new THREE.Mesh(geometry, surface ? addSurface(material) : material);

		mesh.frustumCulled = false;
		scene.add(mesh);
	}

	camera.position.set(0, 5.5, 14);
	camera.lookAt(0, 1, copies > 4 ? -5 : 0);

	for (let i = 0; i < 4; i++) {
		await new Promise(requestAnimationFrame);
		renderer.render(scene, camera);
	}

	const {render, memory} = renderer.info;

	(window as any).result = {
		backend: (renderer.backend as any).isWebGPUBackend ? 'webgpu' : 'webgl2',
		draws: render.drawCalls, triangles: render.triangles, textures: memory.textures, programs: memory.programs,
		textureBytes: (memory as any).texturesSize, attributeBytes: (memory as any).attributesSize
	};
}

run().catch(e => (window as any).result = {error: String(e.stack || e)});
