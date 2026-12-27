import * as THREE from 'three/webgpu';
import letGo from "~/app/three/letGo";
import * as TSL from 'three/tsl';
import Tile from "~/app/objects/Tile";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {Tuning} from "~/lib/game/tuning";

/** For the story: the power is cut, no street lamp burns */
export const StreetPower = {isOn: true};

/** Where the light leaves the model (street_lamp.glb): meters up, and out along the arm */
const HeadHeight = 7.85;
const HeadOut = 1.95;
/** Of the light on the ground. Meters */
const PoolRadius = 7;
/** Over the sidewalk, which lies a little above the ground */
const PoolLift = 0.2;
/** Squares along one side of the patch of light, so that it follows a slope */
const PoolSteps = 4;
const LampColor = [1, 0.66, 0.34];
/** Real lights for the lamps nearest to what is looked at; all others only glow. Their number never changes: that would rebuild shaders */
const RealLights = 4;
const RealLightsOnPhone = 2;
const RealLightReach = 20;
/** How far ahead of the camera the lamps with a real light are looked for */
const LookAhead = 10;
/** Seconds between two choices of those lamps */
const ChooseEvery = 0.25;

interface Lamps {
	tile: Tile;
	/** Heads in tile coordinates: x, y, z per lamp */
	heads: Float32Array;
	meshes: any;
}

/** Street lamps burning after sunset (#296). The posts are instances like any other; this adds only their light */
export default function createStreetLights(context: ThreeContext): ThreePart {
	const {systemManager, heights} = context;
	const {positionGeometry, attribute, uv, vec3, vec4, uniform, cameraViewMatrix, cameraProjectionMatrix, modelWorldMatrix} = TSL;
	const strength = uniform(0);
	const poolStrength = uniform(Tuning.light.streetPoolStrength);
	const tiles: Map<Tile, Lamps> = new Map();
	const color = vec3(...LampColor);

	const createMaterial = (): any => {
		const material = new THREE.MeshBasicNodeMaterial();

		material.transparent = true;
		material.depthWrite = false;
		material.blending = THREE.AdditiveBlending;
		// The air would add its own colour over the whole square
		material.fog = false;

		return material;
	};
	/** 1 in the middle of the square, 0 from the rim on */
	const falloff = uv().sub(0.5).length().mul(2).oneMinus().max(0);

	const glow = createMaterial();
	// A square around the head that always faces the camera
	const inView = cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(attribute('head', 'vec3'), 1));
	glow.vertexNode = cameraProjectionMatrix.mul(inView.add(vec4(positionGeometry.xy, 0, 0)));
	glow.colorNode = color.mul(2.5);
	glow.opacityNode = falloff.pow(3).add(falloff.step(0.78).mul(0.8)).mul(strength);

	const pool = createMaterial();
	pool.polygonOffset = true;
	pool.polygonOffsetFactor = -2;
	pool.colorNode = color;
	pool.opacityNode = falloff.pow(2).mul(poolStrength).mul(strength);

	const createGlow = (heads: Float32Array): any => {
		const square = new THREE.PlaneGeometry(1.8, 1.8);
		const geometry = new THREE.InstancedBufferGeometry();

		geometry.index = square.index;
		geometry.setAttribute('position', square.attributes.position);
		geometry.setAttribute('uv', square.attributes.uv);
		geometry.setAttribute('head', new THREE.InstancedBufferAttribute(heads, 3));
		geometry.instanceCount = heads.length / 3;

		return new THREE.Mesh(geometry, glow);
	};

	/** One mesh for all patches of a tile. `posts`: x, y, z of the foot, in tile coordinates */
	const createPools = (tile: Tile, heads: Float32Array, posts: number[]): any => {
		const row = PoolSteps + 1;
		const position: number[] = [];
		const uvs: number[] = [];
		const index: number[] = [];

		for (let lamp = 0; lamp < heads.length / 3; lamp++) {
			const first = position.length / 3;

			for (let i = 0; i < row; i++) {
				for (let j = 0; j < row; j++) {
					const x = heads[lamp * 3] + (i / PoolSteps * 2 - 1) * PoolRadius;
					const z = heads[lamp * 3 + 2] + (j / PoolSteps * 2 - 1) * PoolRadius;
					const [wx, wz] = [tile.position.x + x, tile.position.z + z];
					const y = heights.isKnown(wx, wz) ? heights.getHeightAt(wx, wz) : posts[lamp];

					position.push(x, y + PoolLift, z);
					uvs.push(i / PoolSteps, j / PoolSteps);
				}
			}

			for (let i = 0; i < PoolSteps; i++) {
				for (let j = 0; j < PoolSteps; j++) {
					const a = first + i * row + j;

					index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
				}
			}
		}

		const geometry = new THREE.BufferGeometry();

		geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setIndex(index);

		return new THREE.Mesh(geometry, pool);
	};

	const lights: any[] = [];

	for (let i = 0; i < (isPhone() ? RealLightsOnPhone : RealLights); i++) {
		const light = new THREE.PointLight(new THREE.Color(...LampColor), 0, RealLightReach, 1.5);

		lights.push(light);
		context.world.add(light);
	}

	const ahead = new THREE.Vector3();
	let sinceChoice = ChooseEvery;

	const chooseLights = (): void => {
		const {x, z} = systemManager.getSystem(SceneSystem).objects.camera.position;

		context.camera.getWorldDirection(ahead);

		const [lookX, lookZ] = [x + ahead.x * LookAhead, z + ahead.z * LookAhead];
		const nearest: {x: number; y: number; z: number; distance: number}[] = [];

		for (const {tile, heads} of tiles.values()) {
			for (let i = 0; i < heads.length; i += 3) {
				const [wx, wz] = [tile.position.x + heads[i], tile.position.z + heads[i + 2]];
				const distance = Math.hypot(wx - lookX, wz - lookZ);

				if (nearest.length < lights.length || distance < nearest[nearest.length - 1].distance) {
					nearest.push({x: wx, y: heads[i + 1], z: wz, distance});
					nearest.sort((a, b) => a.distance - b.distance);
					nearest.length = Math.min(nearest.length, lights.length);
				}
			}
		}

		lights.forEach((light, i) => {
			if (nearest[i]) {
				light.position.set(nearest[i].x, nearest[i].y - 0.4, nearest[i].z);
			}

			light.userData.hasLamp = !!nearest[i];
		});
	};

	return {
		update(deltaTime: number): void {
			// The sun sinks below the horizon: the lamps come on over the next four degrees
			const up = -systemManager.getSystem(MapTimeSystem).sunDirection.y;
			const night = StreetPower.isOn ? THREE.MathUtils.clamp(-up / 0.07, 0, 1) : 0;

			strength.value = night;
			poolStrength.value = Tuning.light.streetPoolStrength;
			sinceChoice += deltaTime;

			if (night > 0 && sinceChoice >= ChooseEvery) {
				sinceChoice = 0;
				chooseLights();
			}

			for (const light of lights) {
				light.intensity = light.userData.hasLamp ? night * Tuning.light.streetLampPower : 0;
			}

			for (const {meshes} of tiles.values()) {
				meshes.visible = night > 0;
			}
		},
		addTile(tile: Tile, group: any): void {
			const instances = tile.instanceBuffers.get('streetLamp')?.rawLOD0;

			if (!instances || instances.length === 0) {
				return;
			}

			// x, y, z, scale and turn per post
			const count = instances.length / 5;
			const heads = new Float32Array(count * 3);
			const feet: number[] = [];

			for (let i = 0; i < count; i++) {
				const [x, y, z, scale, turn] = instances.subarray(i * 5, i * 5 + 5);

				heads.set([x + Math.sin(turn) * HeadOut * scale, y + HeadHeight * scale, z + Math.cos(turn) * HeadOut * scale], i * 3);
				feet.push(y);
			}

			const meshes = new THREE.Group();

			for (const mesh of [createPools(tile, heads, feet), createGlow(heads)]) {
				// The glow is moved in the shader, a bounding sphere would not know
				mesh.frustumCulled = false;
				meshes.add(mesh);
			}

			meshes.name = 'streetLights';
			group.add(meshes);
			tiles.set(tile, {tile, heads, meshes});
		},
		removeTile(tile: Tile, group: any): void {
			group.getObjectByName('streetLights')?.children.forEach(letGo);
			tiles.delete(tile);
		}
	};
}
