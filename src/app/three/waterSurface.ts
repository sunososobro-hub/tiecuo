import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import '../../../partmoor/water.js';
import {getRapids, getWaterExtras} from "~/app/three/waterExtras";
import type {WaterBank} from "~/app/three/waterBank";
import type {SkyUniforms} from "~/app/three/parts";
import {SeaConfig} from "~/lib/scenery/seaState";

// How water looks is partmoor's (`clearWaterNodes`, #1086): here only what the map knows is handed to it
const {attribute, cameraPosition, Discard, float, mix, positionWorld, select, varying, vec2, vec3} = TSL;

/** Height of the far bank in the mirrored sky, 0 to 1: none out at sea */
const BankHeight = 0.1;
/** Rivers of Taiwan carry silt: greyer and greener than the clear water of partmoor. In sRGB */
const Look = {shallow: '#59695a', middle: '#26474a', deep: '#152f3a', foam: '#c9d2cf', strands: 0.7};

/** The narrowest brook looks so many times deeper than it is wide, and a bit */
const BrookDepth = 3;

/** Side of the picture of ripples, pixels */
const PictureSize = 256;

export interface Water {
	/** In sRGB */
	color: any;
	roughness: any;
	normal: any;
	/** The mirrored sky, linear */
	light: any;
	/** Less than 1 where the bed is seen through it: only for waves that come ashore */
	opacity?: any;
}

/** The ripples that `getWaterSurface` reads: worked out, not loaded */
export function createWaterPicture(): any {
	const picture = new THREE.DataTexture(Partmoor.rippleNoise(PictureSize), PictureSize, PictureSize, THREE.RGBAFormat);

	picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
	picture.magFilter = THREE.LinearFilter;
	picture.minFilter = THREE.LinearMipmapLinearFilter;
	picture.generateMipmaps = true;
	picture.anisotropy = 4;
	picture.needsUpdate = true;

	return picture;
}

let nodes: ReturnType<typeof Partmoor.clearWaterNodes>;

const draw = (input: any, look: any, hasExtras: boolean = false): Water => {
	nodes ??= Partmoor.clearWaterNodes(TSL);

	const extras = hasExtras ? getWaterExtras(nodes) : null;

	return nodes.surface({...input, ...extras?.input, toEye: cameraPosition.sub(positionWorld), clip: false}, {...Look, ...extras?.look, ...look});
};

/** `getWaterSurface` far from any shore, where nothing flows: goes on without a seam where that ends. The land draws it, before anything it could mirror */
export function getOpenSea(picture: any, at: any, time: any, strength: any, sky: SkyUniforms): Water {
	return draw({picture, at, time, strength, sky}, {bank: 0});
}

/** The sea near the camera, which rises (#1293). `waves`: of partmoor's `createSeaWaves`, `shore`: meters to the land. `isOffshore`: with foam along the wind and light in the crests (#1400) */
export function getSeaSurface(
	picture: any, at: any, time: any, strength: any, sky: SkyUniforms, shore: any, waves: any, toSun: any, isOffshore: boolean
): Water {
	// the foam is paid with the pictures of the strands
	return draw({picture, at, time, strength, sky, shore, waves, toSun}, {bank: 0, ...(isOffshore ? {...SeaConfig.offshore.look, strands: 0} : {})}, true);
}

/** Water with a shape of its own, which is not the map's (#1194). `shore`: meters to its edge, `flow`: the way it runs */
export function getStream(picture: any, at: any, time: any, strength: any, sky: SkyUniforms, shore: any, flow: any): Water {
	return draw({picture, at, time, strength, sky, shore, flow}, {bank: BankHeight}, true);
}

/** Of the map's water: xy the way it runs, z how steeply, w how narrow it is (#1508). Bytes, 128 for 0: see packGround */
export const getFlow = (): any => varying(attribute('flow', 'vec4').mul(255).sub(128).div(127)).toVar();

/**
 * All water of the map: rivers with their current and their bank (#1085), ponds and the sea.
 * `flow`: see `getFlow`. `isSea` (0 or 1): the sea has its coast of its own (#780), no bank is drawn there
 */
export function getWaterSurface(
	picture: any, at: any, distance: any, time: any, strength: any, bank: WaterBank, flow: any, isSea: any, up: any, sky: SkyUniforms
): Water {
	const shore = mix(bank.line, distance, isSea).toVar();
	// The middle of a brook is as dark as that of a wider one, or it is as pale as a dirt road
	const deeper = flow.w.max(0).mul(BrookDepth).add(1).toVar();
	const water = draw(
		{picture, at, time, strength, sky, shore: shore.mul(select(shore.greaterThan(0), deeper, 1)), flow: vec2(flow.x, flow.y), slope: flow.z},
		{bank: mix(float(BankHeight), 0, isSea), ...getRapids(deeper)},
		true
	);
	const isLand = shore.lessThan(0).toVar();

	Discard(isLand.and(isSea.greaterThan(0.5).or(bank.cover.lessThan(0.5))));

	return {
		color: select(isLand, bank.color, mix(water.color, bank.bed, bank.bare)),
		roughness: select(isLand, bank.roughness, mix(water.roughness, 0.7, bank.bare)),
		normal: select(isLand, up, water.normal),
		light: select(isLand, vec3(0), water.light.mul(bank.bare.oneMinus()))
	};
}
