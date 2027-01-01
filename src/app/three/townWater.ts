import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type {ThreeContext} from "~/app/three/parts";
import type {TownWater} from "~/lib/scenery/town";

// The river of the town of the island (#1194), which the map knows nothing of: its surface is the water of all rivers here, and
// what falls down the cliff into it is drawn below.
// 自己寫 瀑布：partmoor `water` 只有躺平的水面，沒有直立的水簾和水霧

/** Corners from one bank to the other: the color follows how far the bank is */
const Across = 6;
/** Of a sheet, from the top to the bottom, and how far it bends away from the rock. Meters */
const Down = 8;
const Bend = 0.35;
/** Meters a second */
const FallSpeed = 7;
const Puffs = 28;
/** Seconds one of them lives, and how high it gets */
const Life = 4;
const Rise = 3.2;

/** In the meters of the island. `flow` is the way it runs on the map, x to the north and z to the east */
function buildRiver({line, still}: TownWater): any {
	const position: number[] = [];
	const shore: number[] = [];
	const flow: number[] = [];
	const index: number[] = [];

	line.forEach(([x, z, half, level], i) => {
		const [[ax, az], [bx, bz]] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
		const length = Math.hypot(bx - ax, bz - az);
		const [dx, dz] = [(bx - ax) / length, (bz - az) / length];

		for (let k = 0; k <= Across; k++) {
			const out = (k / Across * 2 - 1) * half;

			position.push(x + dz * out, level, z - dx * out);
			shore.push(half - Math.abs(out) + 0.05);
			flow.push(...still ? [0, 0] : [-dz * 0.7, dx * 0.7]);

			if (i > 0 && k > 0) {
				const last = position.length / 3 - 1;
				const [a, b] = [last - Across - 2, last - Across - 1];

				index.push(a, last - 1, b, b, last - 1, last);
			}
		}
	});

	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
	geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
	geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
	geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
	geometry.setIndex(index);
	return geometry;
}

function buildSheet({x, z, top, bottom, wide: [above, below], turn}: TownWater['falls'][0]): any {
	const geometry = new THREE.PlaneGeometry(1, 1, 4, Down);
	const {position} = geometry.attributes;

	for (let i = 0; i < position.count; i++) {
		const fallen = 0.5 - position.getY(i);

		position.setXYZ(i, position.getX(i) * (above + (below - above) * fallen), top + (bottom - top) * fallen, Math.sin(Math.PI * fallen * 0.9) * Bend);
	}

	geometry.computeVertexNormals();
	return geometry.rotateY(turn).translate(x, 0, z);
}

/** Strands of white water running down, torn at the edges */
function createSheetMaterial(picture: any, time: any, height: number): any {
	const {float, mix, smoothstep, texture, uv, vec2, vec3} = TSL;
	const fallen = uv().y.oneMinus().mul(height);
	const strand = (across: number, along: number, speed: number, salt: number): any => {
		const read = texture(picture, vec2(uv().x.mul(across).add(salt), fallen.sub(time.mul(speed)).div(along)));

		return read.z.mul(0.6).add(read.w.mul(0.4));
	};
	const body = strand(1.1, 26, FallSpeed, 0.13).mul(0.55).add(strand(2.3, 11, FallSpeed * 1.35, 0.57).mul(0.45)).toVar();
	const white = smoothstep(0.38, 0.62, body);
	const edge = uv().x.sub(0.5).abs().mul(2);
	const material = new THREE.MeshStandardNodeMaterial({roughness: 0.5, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false});

	material.colorNode = mix(vec3(0.34, 0.46, 0.5), vec3(0.92, 0.96, 0.98), white);
	material.opacityNode = mix(float(0.5), 0.94, white).mul(smoothstep(1, 0.62, edge.add(body.sub(0.5).mul(0.7))));
	return material;
}

/** Soft puffs over the pool, moved by the shader as the smoke in the temple is. `scale`: map units in a meter */
function createMist({x, z, bottom, wide}: TownWater['falls'][0], time: any, scale: number): any {
	const {attribute, cameraProjectionMatrix, cameraViewMatrix, fract, modelWorldMatrix, positionGeometry, sin, uv, vec3, vec4} = TSL;
	const square = new THREE.PlaneGeometry(1, 1);
	const geometry = new THREE.InstancedBufferGeometry();
	const data = new Float32Array(Puffs * 4);

	for (let i = 0; i < Puffs; i++) {
		const turn = i * 2.39996;
		const out = Math.sqrt((i + 0.5) / Puffs) * wide[1];

		data.set([x + Math.cos(turn) * out, bottom, z + 0.9 + Math.abs(Math.sin(turn)) * out * 0.8, fract01(i * 0.618)], i * 4);
	}

	geometry.index = square.index;
	geometry.setAttribute('position', square.attributes.position);
	geometry.setAttribute('uv', square.attributes.uv);
	geometry.setAttribute('puff', new THREE.InstancedBufferAttribute(data, 4));
	geometry.instanceCount = Puffs;

	const puff = attribute('puff', 'vec4');
	const age = fract(time.div(Life).add(puff.w));
	const foot = vec3(puff.x.add(sin(age.mul(5).add(puff.w.mul(31))).mul(0.3)), puff.y.add(age.mul(Rise)), puff.z.add(age.mul(0.8)));
	const size = age.mul(1.8).add(1.1).mul(scale);
	const material = new THREE.MeshBasicNodeMaterial();

	material.transparent = true;
	material.depthWrite = false;
	material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(foot, 1))
		.add(vec4(positionGeometry.x.mul(size), positionGeometry.y.mul(size), 0, 0)));
	material.colorNode = vec3(0.86, 0.9, 0.92);
	material.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().max(0).mul(age.mul(5).clamp(0, 1)).mul(age.oneMinus()).mul(0.3);

	const mesh = new THREE.Mesh(geometry, material);

	// moved in the shader, a bounding sphere would not know
	mesh.frustumCulled = false;
	return mesh;
}

const fract01 = (value: number): number => value - Math.floor(value);

export default function buildTownWater({materials, view}: ThreeContext, water: TownWater, scale: number): any {
	const group = new THREE.Group();
	const river = new THREE.Mesh(buildRiver(water), materials.createStream());

	// what it mirrors, and what stands in it, has to be drawn before
	river.renderOrder = 2;
	river.receiveShadow = true;
	group.add(river);

	for (const fall of water.falls) {
		const sheet = new THREE.Mesh(buildSheet(fall), createSheetMaterial(materials.waterPicture, view.time, fall.top - fall.bottom));
		const mist = createMist(fall, view.time, scale);

		sheet.renderOrder = 3;
		mist.renderOrder = 4;
		group.add(sheet, mist);
	}

	return group;
}
