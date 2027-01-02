import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {cameraPosition, float, If, mix, smoothstep, vec3} from 'three/tsl';
import type {CloseGround} from "~/app/three/closeGround";
import ForestParts from "~/app/three/forestParts";
import {groundNoise, groundTexture, GroundPlace, toLinear} from "~/app/three/groundNodes";
import {RoomLowest, RoomReach} from "~/lib/tile-processing/tile3d/forestRoom";

/** From here to there the trees give way to crowns drawn on the ground. Meters */
export const CrownsFrom = [270, 340];

/**
 * How the drawn crowns look (#1207), see `forestCanopy` in partmoor: single ones are lost early, or a whole mountain glitters in one pattern;
 * groups of trees stay; a slope in its own shade stays dark beyond the shadow maps too
 */
const Crowns = {soft: [0.1, 0.9], hold: 1, patchy: 0.7};

const smooth = (a: number, b: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));

	return t * t * (3 - 2 * t);
};

/** Rise per meter: from here to there the earth no longer holds a wood (#283) */
const [CliffFrom, CliffTo] = [1.2, 1.8];
/** The same beside roads and houses, where a steep cut is held by concrete */
const [WallFrom, WallTo] = [0.55, 0.85];
/** Meters from the road that such a wall takes */
const WallWidth = 5;

/** Where its floor begins, by the meters to the nearest open place */
export const getWoodAmount = (room: any): any => smoothstep(-0.2, 2.5, room);

export const getHold = (slope: any): any => smoothstep(CliffFrom, CliffTo, slope).oneMinus();

/** What grows where, by the meters to the nearest road, river, house or field and the rise per meter: 0 to 1 each */
export function getForestShares(room: number, slope: number = 0): {trees: number; plants: number; edge: number} {
	const hold = (1 - smooth(CliffFrom, CliffTo, slope)) * (room < WallWidth ? 1 - smooth(WallFrom, WallTo, slope) : 1);

	return {
		trees: smooth(2.2, 4, room) * hold,
		plants: smooth(0.2, 0.8, room) * hold,
		// Silvergrass, shrubs and flowers in the sun
		edge: room > 0 ? 1 - smooth(4, 9, room) : 0
	};
}

/** Meters of room out of the green channel of `BuiltUpLand` */
export const toRoom = (green: any): any => green.mul(RoomReach - RoomLowest).add(RoomLowest);

/** Room where no tile is loaded: the hills of Taiwan are wooded, the plains and the highest ridges are not */
export function guessWood(slope: any, height: any, xz: any): any {
	const steep = smoothstep(0.12, 0.3, slope.length().add(groundNoise(xz.div(310)).sub(0.5).mul(0.16)));

	return toRoom(steep.max(smoothstep(700, 1000, height)).mul(smoothstep(60, 160, height)).mul(smoothstep(3500, 3900, height).oneMinus()));
}

/** The same for single places without the noise, as a share of the trees: what the shader says on average. Slope: rise per meter, height: meters */
export const guessTrees = (slope: number, height: number): number =>
	Math.max(smooth(0.14, 0.3, slope), smooth(700, 1000, height)) * smooth(90, 160, height) * (1 - smooth(3500, 3900, height)) * (1 - smooth(CliffFrom, CliffTo, slope));

export interface ForestLand {
	/** Linear */
	color: any;
	amount: any;
	normal: any;
	/** From what it is to what it is there, if near the camera some of it is under water or has a height */
	roughen?(dry: any): any;
}

/**
 * The ground of the wood: dead leaves near by, crowns far away.
 * @param room meters to the nearest open place
 * @param ground the place with the origin of the patterns
 * @param position from the pivot, with the height
 * @param up normal of the land, in the world
 * @param close what closeGround.ts has for this place, asked with the land `forest`
 * @param needles how many of the trees far away have needles, 0 to 1, out of what the height alone says
 */
export function getForestLand(
	{land, room, ground, position, up, sun, cover = float(1), close = null, needles = (byHeight: any): any => byHeight}: {
		land: any; room: any; ground: GroundPlace; position: any; up: any; sun: any; cover?: any; close?: CloseGround; needles?: (byHeight: any) => any;
	}
): ForestLand {
	const {at, pixel} = ground;
	const amount = getWoodAmount(room).mul(cover).toVar();
	const color = vec3(0).toVar();
	const normal = up.toVar();
	const canopy = ForestParts.forestCanopy(THREE, TSL, {sun, ...Crowns});

	If(amount.greaterThan(0), () => {
		const distance = cameraPosition.distance(position).toVar();
		const crowned = smoothstep(CrownsFrom[0], CrownsFrom[1], distance).toVar();
		const under = smoothstep(2, 7, room).toVar();

		If(crowned.lessThan(1), () => {
			const leaves = toLinear(groundTexture(land, 5, close ? {...ground, at: at.add(close.shift)} : ground, 2.6).rgb).toVar();

			if (close) {
				leaves.assign(mix(leaves, close.plain.color, close.plain.share));
			}

			const patches = groundNoise(at.div(7)).mul(0.6).add(groundNoise(at.div(1.7).add(19)).mul(0.4));
			const mossy = smoothstep(0.5, 0.75, patches);
			const humus = mix(leaves.mul(vec3(1.1, 0.88, 0.64)), leaves.g.mul(vec3(0.6, 0.78, 0.3)), mossy)
				.mul(mix(float(1), float(0.8), under));
			// Too far off for ferns and shrubs: the ground takes their color
			const away = smoothstep(26, 62, distance).mul(0.88);
			const green = vec3(0.052, 0.078, 0.022).mul(groundNoise(at.div(1.1)).mul(0.7).add(groundNoise(at.div(4.3)).mul(0.6)).add(0.25))
				.mul(mix(float(1), float(0.55), under));

			color.assign(mix(close ? humus.mul(close.color) : humus, green, away));

			if (close) {
				normal.assign(vec3(up.x.sub(close.slope.x), up.y, up.z.sub(close.slope.y)).normalize());
			}
		});

		If(crowned.greaterThan(0), () => {
			const crowns = canopy.crowns(at, up, pixel);

			// Whole hillsides differ too: cedars planted on one, old broadleaved wood on the next
			const stands = groundNoise(at.div(260).add(7)).mul(0.6).add(groundNoise(at.div(90).add(31)).mul(0.4));
			const leafy = mix(vec3(1.55, 1.75, 1.15), vec3(2.7, 2.3, 1.25), smoothstep(0.25, 0.75, stands));
			// A wood of cedars is darker. Where nobody says what it is they begin at 500 to 1,200 m (partmoor's `forest`)
			const tint = mix(leafy, leafy.mul(vec3(0.56, 0.72, 0.85)), needles(smoothstep(500, 1200, position.y)).mul(0.85));

			color.assign(mix(color, crowns.colour.mul(tint).mul(mix(float(0.4), float(1), crowns.lit)), crowned));
			normal.assign(mix(close ? normal : up, crowns.normal, crowned).normalize());
		});
	});

	return {color, amount, normal, ...(close && {roughen: (dry: any): any => close.wetRoughness(dry)})};
}
