import * as THREE from 'three/webgpu';
import {attribute, cameraViewMatrix, Fn, int, ivec2, materialRoughness, textureLoad, uniform, uv, varying, varyingProperty, vec3, vec4} from 'three/tsl';
import PeopleSystem from "~/app/systems/PeopleSystem";
import {Costume, PeopleDetail} from "~/app/world/people/Cast";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import {toLinear} from "~/app/three/groundNodes";
import dressPerson, {openCostume, withStuff} from "~/app/three/personMaterial";
import {MaterialScale} from "~/app/three/materialScale";
import {ownPicture} from "~/app/three/ownPicture";

/** Most people in the picture at once */
const MaxPeople = 96;
const Bones = 15;
/** Three texels for every bone, and one for where the person is */
const Texels = Bones * 3 + 1;
/** Metres around the view in which somebody can still throw a shadow into it */
const Margin = 12;
const Tall = 2.2;
/** Farther off a wound is smaller than a pixel or two, metres */
const WoundsFrom = 40;

/** From here on the middle body is drawn, then the far one, metres. The far one is about as many triangles as a passer-by of before */
const LevelFrom = [8, 24];
const LeastReach = 0.4;
/** The soft shadow under everybody's feet (#516): its width in meters, how dark it is where nothing else darkens the
 * ground (the lightest picture has no contact shadows) and where something does, and how far above the ground it lies */
const FootShadowWidth = 1.2;
const FootShadowAlone = 0.75;
const FootShadowBeside = 0.25;
const FootShadowLift = 0.15;
/** Index of the lightest picture, see light.ts */
const LightestPicture = 3;

interface Group {
	mesh: any;
	rows: any;
	count: number;
}

/**
 * People with bones. `Cast` works out how everybody stands right now; this puts the bones of all of them into one small picture, a row for each,
 * and the graphics card bends the bodies by it. People in the same clothes are drawn in one go.
 */
export default function createPeople(context: ThreeContext): ThreePart {
	const data = new Float32Array(Texels * MaxPeople * 4);
	const poses = new THREE.DataTexture(data, Texels, MaxPeople, THREE.RGBAFormat, THREE.FloatType);
	/** One for each level that somebody was seen in; the others are holes, which `flat` leaves out */
	const groups: Map<Costume, Group[]> = new Map();
	/** By what the shader has to do: the clothes come with the mesh (`ownPicture.ts`) */
	const materials: Map<string, any> = new Map();
	const pictures: Map<ImageBitmap, Record<string, any>> = new Map();
	const holder = new THREE.Group();

	const darkness = uniform(FootShadowBeside);
	const footMaterial = new THREE.MeshBasicNodeMaterial({
		color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
	});

	// darkest in the middle, gone at the rim
	footMaterial.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().mul(1.8).clamp(0, 1).mul(darkness);

	const feet = new THREE.InstancedMesh(
		new THREE.PlaneGeometry(FootShadowWidth, FootShadowWidth).rotateX(-Math.PI / 2), footMaterial, MaxPeople
	);
	const footPlace = new THREE.Matrix4();

	feet.frustumCulled = false;
	context.warmup.prepare(feet).then(() => holder.add(feet));

	context.quality.onChange(({people}, index) => {
		PeopleDetail.near = people;
		darkness.value = index < LightestPicture ? FootShadowBeside : FootShadowAlone;
	});
	poses.minFilter = poses.magFilter = THREE.NearestFilter;
	poses.needsUpdate = true;
	context.world.add(holder);

	const createMaterial = ({isOnSkin, relief}: Costume): any => {
		const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: 0.8});
		const vNormal = varyingProperty('vec3', 'vPersonNormal');

		material.positionNode = Fn(() => {
			const row = int(attribute('row', 'float'));
			const joints = attribute('joints', 'vec4').mul(255).round();
			const weights = attribute('weights', 'vec4');
			const read = (column: any): any => textureLoad(poses, ivec2(column, row));
			const rows = [0, 1, 2].map(() => vec4(0).toVar());

			for (const k of ['x', 'y', 'z', 'w']) {
				const first = int(joints[k]).mul(3).toVar();

				rows.forEach((sum, i) => sum.addAssign(read(first.add(i)).mul(weights[k])));
			}

			const at = vec4(attribute('position', 'vec3'), 1).toVar();
			const normal = attribute('normal', 'vec3').toVar();

			vNormal.assign(vec3(...rows.map(line => line.xyz.dot(normal))));

			return vec3(...rows.map(line => line.dot(at))).add(read(int(Bones * 3)).xyz);
		})();
		material.normalNode = cameraViewMatrix.mul(vec4(vNormal, 0)).xyz.normalize();
		// reads material.roughness, which blood lowers below
		material.roughnessNode = materialRoughness.mul(MaterialScale.person.roughness).min(1);

		if (relief) {
			dressPerson(material, material.normalNode);

			return material;
		}

		const color = ownPicture('picture', uv());

		if (isOnSkin) {
			material.transparent = true;
			material.depthWrite = false;
			material.opacityNode = color.a;
			// what lies on the skin is see-through at its edges, and blood is wet
			material.roughness = 0.45;
		} else {
			// a mask and not Discard: the shadow of the hair has its holes too
			material.maskNode = color.a.greaterThan(0.45);
		}

		material.colorNode = vec4(toLinear(color.rgb.mul(varying(attribute('color', 'vec3')))), 1);

		return material;
	};

	const openPlain = (picture: ImageBitmap): Record<string, any> => {
		const image = new THREE.Texture(picture);

		image.flipY = false;
		image.anisotropy = 4;
		image.needsUpdate = true;

		return {picture: image};
	};

	const createGroup = (costume: Costume, source: PartmoorPerson['mesh']): Group => {
		const {color, picture, isOnSkin, relief} = costume;
		const geometry = new THREE.InstancedBufferGeometry();
		const rows = new THREE.InstancedBufferAttribute(new Float32Array(MaxPeople), 1);

		const kind = relief ? 'dressed' : isOnSkin ? 'on skin' : 'plain';
		const isNew = !pictures.has(picture) || !materials.has(kind);

		if (!pictures.has(picture)) {
			pictures.set(picture, relief ? openCostume(costume) : openPlain(picture));
		}

		if (!materials.has(kind)) {
			materials.set(kind, createMaterial(costume));
		}

		rows.setUsage(THREE.DynamicDrawUsage);
		geometry.setIndex(new THREE.BufferAttribute(source.indices, 1));
		geometry.setAttribute('position', new THREE.BufferAttribute(source.position, 3));
		geometry.setAttribute('normal', new THREE.BufferAttribute(source.normal, 3));
		geometry.setAttribute('uv', new THREE.BufferAttribute(source.uv, 2));
		geometry.setAttribute('color', relief ?
			new THREE.BufferAttribute(withStuff(color ?? source.color, source.stuff), 4) : new THREE.BufferAttribute(color ?? source.color, 3));
		geometry.setAttribute('joints', new THREE.BufferAttribute(source.joints, 4, true));
		geometry.setAttribute('weights', new THREE.BufferAttribute(source.weights, 4, true));
		geometry.setAttribute('row', rows);
		geometry.instanceCount = 0;

		const mesh = new THREE.Mesh(geometry, materials.get(kind));

		Object.assign(mesh.userData, pictures.get(picture));

		mesh.frustumCulled = false;
		mesh.castShadow = !isOnSkin;
		mesh.receiveShadow = true;

		// The first in these clothes waits for its shaders and pictures, a few frames. So do the others that come meanwhile (another level of
		// detail): in the picture too soon they send the pictures in the middle of a frame, half a second when seven kinds come at once (#598)
		if (isNew) {
			context.warmup.prepare(mesh);
		}

		const ready = context.warmup.waiting(mesh);

		if (ready) {
			ready.then(() => holder.add(mesh));
		} else {
			holder.add(mesh);
		}

		return {mesh, rows, count: 0};
	};

	const putRow = (costume: Costume, row: number, away: number = 0): void => {
		// a lower picture quality takes the lighter bodies sooner
		const reach = Math.max(LeastReach, PeopleDetail.near / 8);
		const level = Math.min(costume.farther?.length ?? 0, LevelFrom.filter(from => away > from * reach).length);
		const levels = groups.get(costume) ?? [];
		const group = levels[level] ??= createGroup(costume, level > 0 ? costume.farther[level - 1] : costume.mesh);

		groups.set(costume, levels);
		group.rows.array[group.count++] = row;
	};

	const frustum = new THREE.Frustum();
	const matrix = new THREE.Matrix4();
	const ball = new THREE.Sphere();

	return {
		update: (): void => {
			const cast = context.systemManager.getSystem(PeopleSystem).cast;
			const {camera} = context;

			for (const group of Array.from(groups.values()).flat()) {
				group.count = 0;
			}

			feet.count = 0;

			if (cast && cast.shown.length > 0) {
				const {man: first} = cast.shown[0];
				const origin = {x: Math.round(first.x), z: Math.round(first.z)};
				const {x: worldX, z: worldZ} = context.world.position;
				let row = 0;

				holder.position.set(origin.x, 0, origin.z);
				matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
				frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth);

				for (const {man, costume, worn} of cast.shown) {
					ball.center.set(man.x + worldX, man.y + 1, man.z + worldZ);
					ball.radius = Tall * man.scale + Margin;

					if (row === MaxPeople || !man.ready || !frustum.intersectsSphere(ball)) {
						continue;
					}

					putRow(costume, row, man.away);

					// wounds are too small to be seen from afar, an outfit is not
					if (worn && (worn.relief || man.away < WoundsFrom)) {
						putRow(worn, row, worn.relief ? man.away : 0);
					}

					data.set(man.bones, row * Texels * 4);
					data.set([man.x - origin.x, man.y, man.z - origin.z, 1], (row * Texels + Bones * 3) * 4);
					footPlace.makeScale(man.scale, 1, man.scale)
						.setPosition(man.x - origin.x, man.y + FootShadowLift, man.z - origin.z);
					feet.setMatrixAt(row, footPlace);
					row++;
				}

				feet.count = row;
				feet.instanceMatrix.needsUpdate = true;

				poses.needsUpdate = row > 0;
			}

			for (const {mesh, rows, count} of Array.from(groups.values()).flat()) {
				mesh.visible = count > 0;
				mesh.geometry.instanceCount = count;

				if (count > 0) {
					rows.needsUpdate = true;
				}
			}
		}
	};
}
