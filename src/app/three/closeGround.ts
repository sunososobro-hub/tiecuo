// What the ground is like near the camera (#1420): lumps, stones and cracks with a height of their own, which fade into the usual ground some meters away.
// The one place where the materials of the map and the recipes of partmoor meet: groundCatalog.ts says which ground has which recipe and look, the
// numbers are "closeGround" of config.json (docs/tuning.md), how it is drawn is partmoor's `concrete` (soilClose, asphaltClose, pavingClose, gravelClose, partly
// rewritten from GroundsJS, Apache-2.0). Another ground: one more entry in `Recipes`, in the catalog and in config.json. A recipe that is off is not in any shader
import * as TSL from 'three/tsl';
import {cameraPosition, dFdx, dFdy, float, fwidth, mix, positionWorld, select, smoothstep, vec2, vec3} from 'three/tsl';
import {device} from "~/app/device";
import startRecord from "~/app/startRecord";
import {getGrit} from "~/app/three/closeGrit";
import {isPhone} from "~/app/three/engineChoice";
import {CloseRecipe, GroundMaterials} from "~/app/three/groundCatalog";
import type {GroundPlace} from "~/app/three/groundNodes";
import {getHarbourPlace} from "~/app/three/harbourConcrete";
import {HarbourPatternSize} from "~/app/three/harbourPattern";
import config from "~/resources/config.json";

/** What all of them are told about a pixel. Shares are 0 to 1 */
export interface CloseState {
	/** Meters from the pivot, and how the land rises there towards x and z */
	place: any;
	slope: any;
	view: {harbourOffset: any; wetness: any; sun: any; sunlit: any};
	/** How much something else hides it: snow, paving, a wood. From 0.6 on nothing of it is left, and nothing is worked out */
	getCover(): any;
	/** Where its picture is read, for a ground that is drawn with one and its UV */
	uv?: any;
	/** How much grows there, how hard it has been trodden on for years, and what feet pressed just now */
	grass?: any;
	trodden?: any;
	pressed?: any;
	/** Of the material of roads: without it the recipes of roads are left out, with it all others, so that no shader has what it never draws */
	road?: CloseRoad;
}

/** What the map draws on a road already (roadWear.ts), so that nothing is there twice. In meters */
export interface CloseRoad {
	/** From the left edge, and along. Not asked where there are no lanes: a yard, a crossing */
	road: any;
	hasLanes: any;
	laneMeters: number;
	seed: any;
	/** Where wheels run, and where the net of cracks is, 0 to 1 */
	track: any;
	tired: any;
	/** How many of the holes of its look this road has, 0 to 1: a motorway has none */
	holes: any;
	/** The nearest repair: meters to its border, negative inside, which way those grow, how new it is. A phone goes without: it stays flat there */
	mend: {edge: any; way: any; fresh: any};
}

export interface CloseGround {
	/** How far along the ground the line of sight meets it beside the pixel: pictures are to be read there */
	shift: any;
	/** To multiply with, the shade of the sun is in it */
	color: any;
	/** To add, and what is under water has that of water */
	wetRoughness(dry: any): any;
	/** How it rises, to be taken from x and z of a normal; 0 under water */
	slope: any;
	/** How much is under water: pictures have no bumps there */
	water: any;
	/** Of a road: where on it the line of sight comes down, to draw its lines there, and how much is left of their paint; how close all this is, 0 to 1 */
	road?: any;
	paint?: any;
	near: any;
	/** How the picture of the ground is to be read; null where it stays as it is */
	picture: ClosePicture | null;
}

/** The joints and stones of a picture would lie across those that have a height */
export interface ClosePicture {
	/** Where to read it, and how that changes to the next pixels */
	uv: any;
	dx: any;
	dy: any;
	/** How much of its bumps is gone, 0 to 1 */
	flat: any;
}

/** One look: a number, a color, or two numbers: where nobody treads, and where it is trodden */
type Look = Record<string, number | number[]>;

/** The sun's shade between two lumps darkens all of the color: the light that comes from the sky is still there */
const SunShare = 0.75;
/** Half a strip without any of it where the pattern starts again, every 7,920 m: no line to see. Meters */
const SeamHalf = 1.5;
const SeamSoft = 2;

/** Between blades this close together nobody sees the ground: nothing is worked out for it */
const Lawn = [0.5, 0.85];

interface Recipe {
	draw(place: any, look: object, road?: CloseRoad): any;
	/** What a look does not say */
	getUsual(): Look & {waterRoughness: number};
	isOfRoads?: boolean;
	/** From `uv` to where the picture is to be read, and over how much more of it; near: what `draw` gave */
	getPicture?(near: any, place: any, look: any, toUV: (meters: any) => any): {shift: any; dx?: any; dy?: any};
}

/** Loose stones of its own: near the camera only the plain color of the picture is left */
const getGravel = (getUsual: () => Record<string, any>, isBroken: boolean): Recipe => ({
	draw: (place, look) => Partmoor.gravelNodes(TSL, Partmoor.groundNodes(TSL)).gravelClose(place, {...getUsual(), ...look, broken: isBroken}),
	getUsual: getUsual as Recipe['getUsual'],
	getPicture: (near, place, look, toUV) => ({
		shift: toUV(near.at.sub(place.at)), dx: toUV(near.dx.sub(place.dx)), dy: toUV(near.dy.sub(place.dy))
	})
});

/** How much lower than the rest of a lane its tracks count for the rain: as `getRoad` has it */
const TrackLow = [0.15, 0.5];

const Recipes: Record<CloseRecipe, Recipe> = {
	soil: {
		draw: (place, look) => Partmoor.soilNodes(TSL, Partmoor.groundNodes(TSL)).soilClose(place, look),
		getUsual: () => Partmoor.SOIL as ReturnType<Recipe['getUsual']>
	},
	asphalt: {
		isOfRoads: true,
		draw: (place, look: any, {road, hasLanes, laneMeters, seed, track, tired, holes, mend}) =>
			Partmoor.asphaltNodes(TSL, Partmoor.groundNodes(TSL)).asphaltClose({
				...place, road: select(hasLanes, road, place.at).toVar(), seed, track, tired, low: track.mul(TrackLow[1]).add(TrackLow[0]), ...(look.quality === 'high' && {mend})
			}, {...look, lane: laneMeters, holes: look.holes === 0 ? 0 : holes.mul(look.holes)}),
		getUsual: () => Partmoor.ASPHALT as ReturnType<Recipe['getUsual']>
	},
	// `stones`: how many the picture has each way, its joints are where theirs are
	paving: {
		draw: ({uv, ...place}, {stones, ...look}: any) => Partmoor.pavingNodes(TSL, Partmoor.groundNodes(TSL)).pavingClose({...place, tile: uv.mul(stones)}, look),
		getUsual: () => Partmoor.PAVING as ReturnType<Recipe['getUsual']>,
		getPicture: (near, {uv}, {stones}) => ({shift: near.tile.div(stones).sub(uv)})
	},
	gravel: getGravel(() => Partmoor.GRAVEL, false),
	ballast: getGravel(() => ({...Partmoor.GRAVEL, ...Partmoor.BALLAST}), true)
};

const isLow = (): boolean => isPhone() || device === 'weak' || startRecord.isLight;

/** `closeGround.<recipe>.on` of config.json; `?closeground=0` in the address takes all of them away, `?closeground=soil` leaves only those */
export function getOpenRecipes(search: string): CloseRecipe[] {
	const asked = new URLSearchParams(search).get('closeground');
	const all = Object.keys(config.closeGround) as CloseRecipe[];

	return asked === null ? all.filter(name => config.closeGround[name].on) : all.filter(name => asked.split(',').includes(name));
}

export const getLook = (recipe: CloseRecipe, look: string, low: boolean): Look => {
	const {all, looks, phone} = config.closeGround[recipe] as any;

	return {...all, ...looks[look], ...(low && phone)};
};

/** The same number for all of them stays a number: what is plain 0 is not in the shader */
function pickNumber(grounds: {is: any; look: Look}[], name: string, usual: Look, trodden: any): any {
	const values = grounds.map(({look}) => look[name] ?? usual[name]);

	// two numbers that belong together, as `fade` and `size`: partmoor takes them one by one
	if (Array.isArray(usual[name]) && (usual[name] as number[]).length === 2) {
		return [0, 1].map(i => pickNumber(values.map((value, k) => ({is: grounds[k].is, look: {[name]: (value as number[])[i]}})), name, {}, trodden));
	}

	const toNode = (value: number | number[]): any => !Array.isArray(value) ? value :
		value.length === 3 ? vec3(...value) : trodden === undefined ? value[0] : mix(value[0], value[1], trodden);

	if (values.every(value => JSON.stringify(value) === JSON.stringify(values[0]))) {
		return toNode(values[0]);
	}

	return values.slice(1).reduce((rest: any, value, i) => select(grounds[i + 1].is, toNode(value), rest), toNode(values[0]));
}

/**
 * Near 0 everywhere, as the grains are millimeters: see harbourPattern.ts. How large a pixel is comes from the place beside the pivot too: in the
 * pattern of the ground, which goes on for 39 km, it jumps by millimeters, and the edge of a puddle came out as rings
 */
function getClosePlace({place, view}: CloseState, ground: GroundPlace): GroundPlace & {seam: any} {
	const {at} = getHarbourPlace(ground, place, view);
	const toSeam = vec2(HarbourPatternSize / 2).sub(at.abs()).toVar();

	return {
		at, dx: dFdx(place).toVar(), dy: dFdy(place).toVar(), pixel: fwidth(place).length().toVar(),
		seam: smoothstep(SeamHalf, SeamHalf + SeamSoft, toSeam.x.min(toSeam.y)).oneMinus()
	};
}

/** Each ground with a look of its own: `close.look` may say one for each of its textures */
function findGrounds(id: any, ofRoads: boolean): {ids: number[]; recipe: CloseRecipe; look: string}[] {
	const open = getOpenRecipes(location.search).filter(recipe => Boolean(Recipes[recipe].isOfRoads) === ofRoads);

	return GroundMaterials.filter(({close, ids}) => close && open.includes(close.recipe) && (id ? ids.length > 0 : ids.length === 0))
		.flatMap(({close: {recipe, look}, ids}) => typeof look === 'string' ? [{ids, recipe, look}] :
			ids.map(one => ({ids: [one], recipe, look: look[one]})));
}

/** Is there anything of it on a road? Asked before what it has to be told is worked out */
export const hasCloseRoad = (): boolean => findGrounds(true, true).length > 0;

/** From meters on the ground to the UV there, whichever way the picture lies: by how both change to the next pixels */
function getWayToUV(uv: any, {dx, dy}: GroundPlace): (meters: any) => any {
	const [x, y] = [dFdx(uv).toVar(), dFdy(uv).toVar()];
	const area = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).toVar();
	const share = select(area.abs().greaterThan(1e-12), area.reciprocal(), 0).toVar();

	return meters => x.mul(meters.x.mul(dy.y).sub(meters.y.mul(dy.x)).mul(share)).add(y.mul(meters.y.mul(dx.x).sub(meters.x.mul(dx.y)).mul(share)));
}

/**
 * Inside `Fn`, outside any `If()`, before the ground itself is drawn. Null where none of that material's grounds has a recipe that is on.
 * id: which texture it is, or null for the ground under everything
 */
export function getCloseGround(id: any, ground: GroundPlace, state: CloseState): CloseGround {
	const found = findGrounds(id, Boolean(state.road));

	if (!found.length) {
		return null;
	}

	const {view, slope, getCover, uv, grass, trodden, pressed} = state;
	const low = isLow();
	const spot = getClosePlace(state, ground);
	// The ground of a recipe is level: on a slope one looks at it so much more or less aslant
	const lean = (v: any): any => vec3(v.x, v.y.sub(slope.dot(v.xz)), v.z);
	const toEye = lean(cameraPosition.sub(positionWorld).normalize()).toVar();
	const toSun = lean(view.sun).toVar();

	const toUV = uv && found.some(({recipe}) => Recipes[recipe].getPicture) ? getWayToUV(uv, spot) : null;

	// once for all of them: reading the snow costs more than most of what follows
	const hidden = getCover().max(spot.seam).toVar();

	const all = [...new Set(found.map(({recipe}) => recipe))].map((recipe): CloseGround => {
		const {draw, getUsual, getPicture} = Recipes[recipe];
		const usual = getUsual();
		const grounds = found.filter(one => one.recipe === recipe).map(({ids, look}) => ({
			is: id ? ids.map(one => id.equal(one)).reduce((a, b) => a.or(b)) : null, look: getLook(recipe, look, low)
		}));
		const names = [...new Set(grounds.flatMap(({look}) => Object.keys(look)))];
		const isHere = id ? grounds.map(({is}) => is).reduce((a, b) => a.or(b)) : null;
		const place = {
			at: spot.at, dx: spot.dx, dy: spot.dy, pixel: spot.pixel, grit: getGrit(), view: toEye, sun: toSun, wetness: view.wetness,
			cover: isHere ? select(isHere, hidden, 1) : hidden, ...(grass && {grass}), ...(pressed && {pressed}), ...(getPicture && {uv})
		};
		const look = {
			quality: low ? 'low' : 'high', ...Object.fromEntries(names.map(name => [name, pickNumber(grounds, name, usual, trodden)]))
		};
		const near = draw(place, look, state.road);
		const read = toUV && getPicture?.(near, place, look, toUV);

		return {
			shift: near.at.sub(spot.at),
			color: low ? near.color : near.color.mul(mix(1, near.lit, view.sunlit.mul(SunShare))),
			wetRoughness: (dry): any => mix(dry.add(near.roughness), usual.waterRoughness, near.water),
			slope: near.slope, water: near.water, near: near.near, ...(state.road && {road: near.road, paint: near.paint}),
			picture: read ? {uv: read.shift, dx: read.dx ?? vec2(0), dy: read.dy ?? vec2(0), flat: near.near} : null
		};
	}).reduce((all, one) => ({
		// a pixel is of one ground only, the others are as if they were not there. Roads have one recipe
		...one, shift: all.shift.add(one.shift), color: all.color.mul(one.color), slope: all.slope.add(one.slope), water: all.water.max(one.water),
		near: all.near.max(one.near),
		wetRoughness: (dry): any => one.wetRoughness(all.wetRoughness(dry)),
		picture: all.picture && one.picture ? {
			uv: all.picture.uv.add(one.picture.uv), dx: all.picture.dx.add(one.picture.dx), dy: all.picture.dy.add(one.picture.dy),
			flat: all.picture.flat.max(one.picture.flat)
		} : all.picture ?? one.picture
	}));

	return {...all, picture: all.picture && {
		uv: uv.add(all.picture.uv).toVar(), dx: dFdx(uv).add(all.picture.dx).toVar(), dy: dFdy(uv).add(all.picture.dy).toVar(), flat: all.picture.flat
	}};
}

/**
 * The same for the ground under everything. Also gives what `groundSoil` of partmoor is to be told instead of `ground`: where to read its pictures,
 * and where grass grows, which has been worked out here already
 */
export function getCloseLand(
	ground: GroundPlace, state: Omit<CloseState, 'grass' | 'trodden'>, profile: PartmoorSoilProfile, noises: any
): {close: CloseGround | null; input: {ground: GroundPlace; grown?: any}} {
	if (!findGrounds(null, false).length) {
		return {close: null, input: {ground}};
	}

	const grown = Partmoor.groundSoilCover(TSL, {ground}, profile, noises);
	const close = getCloseGround(null, ground, {
		...state, grass: grown.cover, trodden: grown.trodden,
		getCover: () => state.getCover().max(smoothstep(Lawn[0], Lawn[1], grown.cover))
	});

	return {close, input: {ground: {...ground, at: ground.at.add(close.shift).toVar()}, grown}};
}
