import {cameraPosition, float, floor, fract, max, mix, normalWorldGeometry, positionWorld, reflect, select, sin, smoothstep, step, vec2, vec3} from 'three/tsl';
import {groundHash} from "~/app/three/groundNodes";
import type {SkyUniforms} from "~/app/three/parts";

/** Meters from a wall to the houses across the street that its windows mirror, how wide those are and how high they get */
const Across = 34;
const HouseWidth = 19;
const Highest = 46;
/** Meters of a floor and of a window with its wall in what is mirrored */
const Floor = 3.4;
const Bay = 2.7;
/** How far panes stand out of line with one another, and how wavy one is, radians */
const Askew = 0.014;
const Wavy = 0.006;
/** Share of the light that glass throws back seen straight on: a plain window, and the coated panes of a curtain wall */
const PlainGloss = 0.09;
const CoatedGloss = 0.26;

/** 1 on the glass of a wall: its mask says smooth metal, which no other part of a house is */
export function getGlassShare(mask: any): any {
	return smoothstep(0.3, 0.7, mask.y).mul(smoothstep(0.15, 0.4, mask.x).oneMinus());
}

interface Pane {
	sky: SkyUniforms;
	/** UV of the wall, one unit is one picture */
	place: any;
	/** Shifts world meters so that the pattern stays when the origin moves */
	offset: any;
	/** Bool: a curtain wall */
	isCurtain: any;
	/** Pictures of the wall per pixel */
	pixel: any;
}

/**
 * What a window mirrors (#485): the sky, and up to the height of the houses across the street
 * those. The houses are made up: where the mirrored look meets a street's width away, blocks of the plan say how high one stands there.
 */
export function getGlassLight({sky, place, offset, isCurtain, pixel}: Pane): any {
	// Two panes side by side in a picture
	const pane = floor(place.mul(2)).toVar();
	// panes smaller than a few pixels would flicker
	const near = smoothstep(0.12, 0.4, pixel.mul(2)).oneMinus().toVar();
	const wall = normalWorldGeometry.toVar();
	const along = vec3(wall.z.negate(), 0, wall.x).toVar();
	const inside = fract(place.mul(2)).sub(0.5);
	const lean = vec2(groundHash(pane.add(17)), groundHash(pane.add(71))).sub(0.5).mul(Askew * 2)
		.add(vec2(sin(inside.x.mul(5).add(pane.y)), sin(inside.y.mul(4).add(pane.x))).mul(Wavy)).mul(near);
	const normal = wall.add(along.mul(lean.x)).add(vec3(0, 1, 0).mul(lean.y)).normalize().toVar();
	const look = positionWorld.sub(cameraPosition).toVar();
	const distance = look.length().toVar();
	const eye = look.div(max(distance, 0.01)).toVar();
	const back = reflect(eye, normal).toVar();
	const flat = max(back.xz.length(), 0.05).toVar();

	const above = mix(sky.horizon, sky.zenith, back.y.max(0).sqrt());
	const hit = positionWorld.xz.add(back.xz.div(flat).mul(Across)).add(offset).toVar();
	const height = positionWorld.y.sub(sky.base).add(back.y.div(flat).mul(Across)).toVar();
	const plot = floor(hit.div(HouseWidth)).toVar();
	const chance = groundHash(plot.add(211)).toVar();
	// Every fifth plot is open
	const top = chance.mul(chance).mul(Highest).add(9).mul(step(0.2, groundHash(plot.add(5)))).toVar();
	const soft = distance.mul(0.004).add(0.25).toVar();
	const isHouse = smoothstep(top.sub(soft), top.add(soft), height).oneMinus();

	// Its wall, with windows as long as they can be told apart
	const wallTone = groundHash(plot.add(83)).mul(0.22).add(0.2);
	const bay = fract(hit.x.add(hit.y).div(Bay)), storey = fract(height.div(Floor));
	const hole = smoothstep(0.22, 0.3, bay).mul(smoothstep(0.78, 0.86, bay).oneMinus())
		.mul(smoothstep(0.28, 0.36, storey)).mul(smoothstep(0.8, 0.88, storey).oneMinus());
	const house = sky.horizon.mul(wallTone).mul(mix(float(0.78), mix(float(1), float(0.45), hole), smoothstep(40, 110, distance).oneMinus()));
	const street = smoothstep(-0.5, 0.5, height);
	const seen = mix(sky.ground.mul(0.6), mix(above, house, isHouse), street);

	const straight = select(isCurtain, float(CoatedGloss), float(PlainGloss));
	const slant = normal.dot(eye.negate()).clamp(0, 1).oneMinus();
	const gloss = straight.add(straight.oneMinus().mul(slant.pow(5)));
	const tint = select(isCurtain, vec3(0.86, 0.96, 1), vec3(1));

	return seen.mul(gloss).mul(tint);
}
