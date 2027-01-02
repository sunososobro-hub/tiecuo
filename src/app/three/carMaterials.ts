import * as THREE from 'three/webgpu';
import {
	attribute, cameraViewMatrix, cross, dFdx, dFdy, faceDirection, float, fract, Fn, max, mix, positionGeometry, positionView,
	positionViewDirection, pow, property, reflect, select, smoothstep, step, uv, varying, vec2, vec3, vec4,
	materialRoughness
} from 'three/tsl';
import {MaterialScale} from "~/app/three/materialScale";
import {ownPicture} from "~/app/three/ownPicture";
import {GLBGeometry, GLBMaterial} from "~/app/objects/models/parseGLB";
import {AccentNames} from "~/app/world/street/carModels";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import {ViewUniforms} from "~/app/three/materials";
import {SkyUniforms, ThreeContext} from "~/app/three/parts";
import {toLinear} from "~/app/three/groundNodes";

/** What a triangle of a car is, by the name of its material in the library */
enum Stuff {
	Plain,
	Paint,
	Accent,
	Headlight,
	Taillight,
	/** Where a bus goes: letters of light by day too */
	Sign,
	/** On the roof of a taxi */
	SignLamp,
	/** These flash in turn */
	Beacon,
	Beacon_red,
	Beacon_blue
}

/** Of a flashing light: two quick ones, then dark while the other has its turn */
function getFlash(view: ViewUniforms, late: number): any {
	const turn = fract(view.time.mul(1.1).add(late)).toVar();

	return step(turn, 0.38).mul(step(0.4, fract(turn.mul(5.2)).oneMinus()));
}

/** Per car: place and size, how it is turned (quaternion), paint and whether somebody drives it (2: and brakes), second paint */
export const CarStride = 16;
const Layout: [name: string, size: number, offset: number][] = [['place', 4, 0], ['turned', 4, 4], ['paint', 4, 8], ['accent', 3, 12]];

function placeInstances(geometry: any, buffer: any): void {
	for (const [name, size, offset] of Layout) {
		geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
	}
}

/**
 * Everything of one car in one mesh, its glass in a second: the numbers of the materials go with the corners
 * @param isShaded the corners of the model have colors and shade of their own, also under the paint: those of the cars have none that count
 */
export function createCarGeometries(model: GLBGeometry, buffer: any, isShaded: boolean = false): {solid: any; glass: any} {
	const count = model.position.length / 3;
	const tone = new Uint8Array(count * 4);
	const look = new Uint8Array(count * 4);
	const indices: Record<'solid' | 'glass', Uint32Array[]> = {solid: [], glass: []};

	for (const {start, count: size, image, material} of model.parts) {
		const own = model.indices.subarray(start, start + size);
		const {color, roughness, metalness, isBlended, name} = material;
		// The lamps for driving backwards are of the same material
		const isReverse = name === 'Headlight' && model.position[own[0] * 3 + 2] < 0;
		const stuff = isReverse ? Stuff.Plain : AccentNames.includes(name) ? Stuff.Accent : Stuff[name as keyof typeof Stuff];
		const numbers = [stuff ?? Stuff.Plain, roughness * 255, metalness * 255, image ? 255 : 0];
		const rgba = [...color.slice(0, 3).map(linearToSRGB), color[3]].map(value => Math.round(value * 255));

		for (const i of own) {
			tone.set(rgba, i * 4);

			if (isShaded) {
				const own = [0, 1, 2].map(k => model.color[i * 3 + k]);

				tone.set(own.map(value => Math.round(linearToSRGB(value) * 255)), i * 4);

				// painted over: only how dark it is stays, in the place of how solid it is
				if (stuff === Stuff.Paint || stuff === Stuff.Accent) {
					tone[i * 4 + 3] = Math.round(Math.min(1, own[0] / (color[0] || 1)) * 255);
				}
			}

			look.set(numbers, i * 4);
		}

		indices[isBlended ? 'glass' : 'solid'].push(own);
	}

	const attributes: Record<string, any> = {
		position: new THREE.BufferAttribute(model.position, 3),
		normal: new THREE.BufferAttribute(model.normal, 3),
		uv: new THREE.BufferAttribute(model.uv, 2),
		tone: new THREE.BufferAttribute(tone, 4, true),
		look: new THREE.BufferAttribute(look, 4, true)
	};

	const create = (lists: Uint32Array[]): any => {
		if (lists.length === 0) {
			return null;
		}

		const geometry = new THREE.InstancedBufferGeometry();
		const index = new Uint32Array(lists.reduce((sum, list) => sum + list.length, 0));

		lists.reduce((at, list) => (index.set(list, at), at + list.length), 0);
		geometry.setIndex(new THREE.BufferAttribute(index, 1));

		for (const [name, value] of Object.entries(attributes)) {
			geometry.setAttribute(name, value);
		}

		placeInstances(geometry, buffer);

		return geometry;
	};

	return {solid: create(indices.solid), glass: create(indices.glass)};
}

export interface CarPictures {
	color: any;
	normal: any;
	surface: any;
}

async function createPicture(image: GLBMaterial['normal'], isColor: boolean, largest: number): Promise<any> {
	const options: ImageBitmapOptions = {premultiplyAlpha: 'none', colorSpaceConversion: 'none'};
	const blob = new Blob([image.bytes], {type: image.type});
	let bitmap = await createImageBitmap(blob, options);

	if (bitmap.width > largest) {
		const full = bitmap;

		bitmap = await createImageBitmap(full, {...options, resizeWidth: largest, resizeHeight: largest, resizeQuality: 'medium'});
		full.close();
	}

	const picture = new THREE.Texture(bitmap);

	picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	picture.flipY = false;
	picture.anisotropy = 4;
	picture.needsUpdate = true;

	return picture;
}

/** A car has one set of pictures for all of it */
export async function createCarPictures(model: GLBGeometry, largest: number): Promise<CarPictures> {
	const {image, material} = model.parts.find(part => part.image);
	const [color, normal, surface] = await Promise.all([
		createPicture(image, true, largest),
		createPicture(material.normal, false, largest),
		createPicture(material.surface, false, largest)
	]);

	return {color, normal, surface};
}

const rotate = (v: any, q: any): any => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

function placeCar(material: any): any {
	const place = attribute('place', 'vec4');
	const turned = attribute('turned', 'vec4');

	material.positionNode = rotate(positionGeometry, turned).mul(place.w).add(place.xyz);

	const normal = varying(rotate(attribute('normal', 'vec3'), turned));

	return cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize().mul(faceDirection);
}

/** The normal of the picture, without tangents: how the UV run over the surface gives them (three's own way) */
function bend(normal: any, picture: any): any {
	const [q0, q1] = [dFdx(positionView), dFdy(positionView)];
	const [st0, st1] = [dFdx(uv()), dFdy(uv())];
	const q1perp = cross(q1, normal);
	const q0perp = cross(normal, q0);
	const t = q1perp.mul(st0.x).add(q0perp.mul(st1.x)).toVar();
	const b = q1perp.mul(st0.y).add(q0perp.mul(st1.y)).toVar();
	const length = max(t.dot(t), b.dot(b)).toVar();
	const size = select(length.greaterThan(1e-20), length.max(1e-20).inverseSqrt(), 0).mul(faceDirection);

	// V runs down in glTF
	return t.mul(picture.x.mul(size)).add(b.mul(picture.y.negate().mul(size))).add(normal.mul(picture.z)).normalize();
}

/** What a shiny thing in the street mirrors: sky, a dark band of houses and trees around, the road */
function getMirrored(sky: SkyUniforms, normal: any): any {
	const inView = reflect(positionViewDirection.negate(), normal);
	const height = vec4(inView, 0).mul(cameraViewMatrix).y.toVar();
	const above = mix(sky.horizon, sky.zenith, height.max(0).sqrt());
	const around = sky.horizon.mul(0.22);

	return mix(around, above, smoothstep(0.02, 0.3, height)).mul(mix(0.55, 1, smoothstep(-0.4, 0, height)));
}

/** Share of the light a clear surface throws back */
const getGloss = (normal: any): any => pow(float(1).sub(normal.dot(positionViewDirection).clamp(0, 1)), 5).mul(0.96).add(0.04);

/** Paint, plastic, chrome, rubber and lamps of all cars. Each mesh brings its own `CarPictures` in `userData` (`ownPicture.ts`) */
function createSolidMaterial({sky, view}: ThreeContext): any {
	const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide});
	const normal = property('vec3', 'carNormal');
	const roughness = property('float', 'carRoughness');
	const metalness = property('float', 'carMetalness');
	const glow = property('vec3', 'carGlow');
	const base = placeCar(material);

	material.colorNode = Fn(() => {
		const tone = varying(attribute('tone', 'vec4')).toVar();
		const look = varying(attribute('look', 'vec4')).toVar();
		const paint = varying(attribute('paint', 'vec4')).toVar();
		const stuff = look.x.mul(255).round().toVar();
		const is = (kind: Stuff): any => stuff.equal(kind);
		const hasPicture = look.w.greaterThan(0.5).toVar();
		const surface = ownPicture('surface', uv()).toVar();
		const own = select(is(Stuff.Paint), paint.rgb.mul(tone.a), select(is(Stuff.Accent), varying(attribute('accent', 'vec3')).mul(tone.a), toLinear(tone.rgb)));
		const color = own.mul(select(hasPicture, ownPicture('color', uv(), true).rgb, vec3(1))).toVar();
		const open = select(hasPicture, surface.x, 1).toVar();

		roughness.assign(select(hasPicture, surface.y, look.y).max(0.06).mul(MaterialScale.car.roughness).clamp(0.06, 1));
		metalness.assign(select(hasPicture, surface.z, look.z).mul(MaterialScale.car.metalness).min(1));
		normal.assign(base);
		const strength = vec3(MaterialScale.car.normal, MaterialScale.car.normal, 1);
		normal.assign(bend(base, select(hasPicture, ownPicture('normal', uv()).xyz.mul(2).sub(1).mul(strength), vec3(0, 0, 1))));

		// Nothing else in the picture mirrors yet (docs/engine-three.md, part 2): cars look like plaster without it
		const shine = float(1).sub(roughness);
		const mirrored = getMirrored(sky, normal).mul(open).mul(shine.mul(shine));
		const lamps = smoothstep(0, 0.1, view.windowLight).mul(paint.w.min(1)).toVar();
		const light = select(is(Stuff.Headlight), lamps.mul(6), 0)
			.add(select(is(Stuff.Taillight), lamps.mul(2.5).add(paint.w.sub(1).max(0).mul(7)), 0))
			.add(select(is(Stuff.SignLamp), lamps.mul(1.2), 0))
			.add(select(is(Stuff.Sign), paint.w.mul(0.9), 0))
			.add(select(is(Stuff.Beacon_red), getFlash(view, 0).mul(paint.w).mul(1.5), 0))
			.add(select(is(Stuff.Beacon_blue), getFlash(view, 0.5).mul(paint.w).mul(1.5), 0));

		glow.assign(mirrored.mul(mix(vec3(getGloss(normal)), color, metalness)).add(color.mul(light)));

		return vec4(color.mul(mix(0.45, 1, open)), 1);
	})();
	material.roughnessNode = roughness;
	material.metalnessNode = metalness;
	material.normalNode = normal;
	material.emissiveNode = glow;

	return material;
}

/** One for all cars: windows and the covers of lamps have no picture */
function createGlassMaterial({sky, view}: ThreeContext): any {
	const material = new THREE.MeshStandardNodeMaterial({
		side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true, roughness: 0.08, metalness: 0
	});
	const normal = property('vec3', 'glassNormal');
	const glow = property('vec3', 'glassGlow');
	const base = placeCar(material);

	material.roughnessNode = materialRoughness.mul(MaterialScale.glass.roughness).min(1);
	material.colorNode = Fn(() => {
		const tone = varying(attribute('tone', 'vec4')).toVar();

		normal.assign(base);

		const gloss = getGloss(normal).toVar();
		const solid = mix(tone.a, 1, gloss).toVar();

		const color = toLinear(tone.rgb).toVar();
		const isBeacon = varying(attribute('look', 'vec4')).x.mul(255).round().equal(Stuff.Beacon);
		const flash = select(isBeacon, getFlash(view, 0).mul(varying(attribute('paint', 'vec4')).w).mul(2), 0);

		// What it mirrors does not get thinner with the glass
		glow.assign(getMirrored(sky, normal).mul(gloss).div(solid).add(color.mul(flash)));

		return vec4(color, solid);
	})();
	material.normalNode = normal;
	material.emissiveNode = glow;

	return material;
}

/** The dark under a car, flat on the road: where no sun comes it would float. Length and width are in the place of its second paint */
export function createUnderside(buffer: any): any {
	const geometry = new THREE.InstancedBufferGeometry();
	const material = new THREE.MeshBasicNodeMaterial({
		color: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8
	});
	const place = attribute('place', 'vec4');
	const size = attribute('accent', 'vec3');
	const flat = positionGeometry.mul(vec3(size.x, 1, size.y));
	const fromEdge = varying(vec2(size.x, size.y)).mul(0.5).sub(varying(flat.xz).abs());

	geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5]), 3));
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	placeInstances(geometry, buffer);
	material.positionNode = rotate(flat, attribute('turned', 'vec4')).mul(place.w).add(place.xyz);
	material.opacityNode = smoothstep(0, 0.55, fromEdge.x).mul(smoothstep(0, 0.55, fromEdge.y)).mul(0.6);

	return new THREE.Mesh(geometry, material);
}

const shared: WeakMap<ThreeContext, {solid: any; glass: any}> = new WeakMap();

/** One pair for everything on wheels, so that motorcycles (#1335) need no shaders of their own */
export function getCarMaterials(context: ThreeContext): {solid: any; glass: any} {
	if (!shared.has(context)) {
		shared.set(context, {solid: createSolidMaterial(context), glass: createGlassMaterial(context)});
	}

	return shared.get(context);
}
