// What the ground is like near the camera (#1420): lumps, stones and cracks with a height of their own, which fade into the usual ground some meters away.
// The one place where the materials of the map and the recipes of partmoor meet: groundCatalog.ts says which ground has which recipe and look, the
// numbers are "closeGround" of config.json (docs/tuning.md), how it is drawn is partmoor's `concrete` (soilClose, asphaltClose, pavingClose, gravelClose,
// fieldClose, trackClose, sandClose, woodlandClose, partly rewritten from GroundsJS, Apache-2.0). Another ground: one more entry in `Recipes`, in the catalog and in config.json. A recipe that is off is not in any shader
import * as TSL from 'three/tsl';
import {cameraPosition, cameraWorldMatrix, dFdx, dFdy, float, fwidth, If, mix, positionView, positionWorld, select, smoothstep, vec2, vec3, vec4} from 'three/tsl';
import {device} from "~/app/device";
import startRecord from "~/app/startRecord";
import {getGrit} from "~/app/three/closeGrit";
import {isPhone} from "~/app/three/engineChoice";
import {CloseRecipe, GroundMaterials, TerrainKind} from "~/app/three/groundCatalog";
import {WornLeft} from "~/app/three/grassLand";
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
	/** Where its picture is read, for a ground that is drawn with one and its UV; and the color there (sRGB). dx, dy: how the UV changes to the next pixels */
	uv?: any;
	readPicture?(dx: any, dy: any): any;
	/** Of the ground under everything: which of its looks is asked about, `natural` if not said */
	land?: TerrainKind;
	/** Meters above the sea */
	height?: any;
	/** How much grows there, how hard it has been trodden on for years, and what feet pressed just now */
	grass?: any;
	trodden?: any;
	getPressed?(): any;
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
	/** Bark and leaves the picture beneath must not show through, 0 to 1: it is this color there, before all else is multiplied */
	plain?: {color: any; share: any};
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
	/** place: what partmoor is told, and `uv`, `toUV`, `hand` (1, or -1 where the picture lies mirrored), `height` and `readPicture` as far as there are any */
	draw(place: any, look: object, road?: CloseRoad): any;
	/** What a look does not say */
	getUsual(): Look & {waterRoughness: number};
	isOfRoads?: boolean;
	/** What feet press into it lasts: groundMarks.ts */
	isMarked?: boolean;
	/** Its colors are to multiply light with. Without it they multiply the sRGB of a picture, and are tuned for that */
	isLight?: boolean;
	/** From `uv` to where the picture is to be read, over how much more of it, and how much of its bumps is gone (`near` if not said). near: what `draw` gave */
	getPicture?(near: any, place: any, look: any): {shift: any; dx?: any; dy?: any; flat?: any};
}

const getNoises = (): any => Partmoor.groundNodes(TSL);
const toSRGB = (light: any): any => light.max(0).pow(1 / 2.2);

/** What a place has for the recipes here; partmoor is not told */
const forPartmoor = ({uv, toUV, hand, height, readPicture, ...place}: any): any => place;

/** soak: how much of the rain stays on it, 0 to 1, the rest runs off: with all of it a field is under water up to the ridges */
const soaked = ({wetness, ...place}: any, soak: any): any => ({...forPartmoor(place), wetness: wetness.mul(soak)});

/** So much wider than the map says mapmoor draws a road of sand; its picture is as long as the road is wide there (`getPathParams`) */
const SandRoadStretch = 1.7;
/** Map units of a meter in the middle of Taiwan */
const MetersStretch = 1 / Math.cos(23.7 * Math.PI / 180);
/** From the edge of a road to the middle of a track, both sides together. Meters */
const TrackMargin = 0.7;

/**
 * How wide a road is drawn, where U goes from 0 to 1 across it. Its corners do not say: taken from how U changes to the next pixels, which are a millimeter
 * apart. Roads have half or whole meters, rounded to those it is the same from pixel to pixel
 */
function getRoadWidth(uv: any): any {
	const level = (v: any): any => cameraWorldMatrix.mul(vec4(v, 0)).xz.toVar();
	const [a, b] = [level(dFdx(positionView)), level(dFdy(positionView))];
	const [x, y] = [dFdx(uv.x).toVar(), dFdy(uv.x).toVar()];
	const area = a.x.mul(b.y).sub(a.y.mul(b.x)).abs();
	const rise = vec2(x.mul(b.y).sub(y.mul(a.y)), y.mul(a.x).sub(x.mul(b.x))).length();
	const half = SandRoadStretch * MetersStretch / 2;

	return area.div(rise.max(1e-9)).div(half).round().clamp(2, 24).mul(half);
}

/** Loose stones of its own: near the camera only the plain color of the picture is left */
const getGravel = (getUsual: () => Record<string, any>, isBroken: boolean): Recipe => ({
	draw: (place, look) => Partmoor.gravelNodes(TSL, getNoises()).gravelClose(forPartmoor(place), {...getUsual(), ...look, broken: isBroken}),
	getUsual: getUsual as Recipe['getUsual'],
	getPicture: (near, place) => ({
		shift: place.toUV(near.at.sub(place.at)), dx: place.toUV(near.dx.sub(place.dx)), dy: place.toUV(near.dy.sub(place.dy))
	})
});

const Recipes: Record<CloseRecipe, Recipe> = {
	soil: {
		draw: (place, look) => Partmoor.soilNodes(TSL, getNoises()).soilClose(forPartmoor(place), look),
		getUsual: () => Partmoor.SOIL as ReturnType<Recipe['getUsual']>
	},
	asphalt: {
		isOfRoads: true,
		// Not told that the tracks are lower: the rain that stands in them is drawn by `getRoad`, here it fills the cracks and holes
		draw: (place, look: any, {road, hasLanes, laneMeters, seed, track, tired, holes, mend}) =>
			Partmoor.asphaltNodes(TSL, getNoises()).asphaltClose({
				...forPartmoor(place), road: select(hasLanes, road, place.at).toVar(), seed, track, tired, ...(look.quality === 'high' && {mend})
			}, {...look, lane: laneMeters, holes: look.holes === 0 ? 0 : holes.mul(look.holes)}),
		getUsual: () => Partmoor.ASPHALT as ReturnType<Recipe['getUsual']>
	},
	// `stones`: how many the picture has each way, its joints are where theirs are
	paving: {
		draw: (place, {stones, ...look}: any) => Partmoor.pavingNodes(TSL, getNoises()).pavingClose({...forPartmoor(place), tile: place.uv.mul(stones)}, look),
		getUsual: () => Partmoor.PAVING as ReturnType<Recipe['getUsual']>,
		getPicture: (near, {uv}, {stones}) => ({shift: near.tile.div(stones).sub(uv)})
	},
	gravel: getGravel(() => Partmoor.GRAVEL, false),
	ballast: getGravel(() => ({...Partmoor.GRAVEL, ...Partmoor.BALLAST}), true),
	// The furrows are where the picture has its dark lines. `picture`: map units one of it is laid over, `rows`: how many lines it has, `top`: on which the
	// first ridge is, `green`: how much what is green on it holds the earth together, `bumps`: how much is left of the bumps of the picture
	field: {
		isLight: true,
		draw(place, {picture, rows, top, green, bumps, soak, ...look}: any) {
			const {uv, hand, cover, pixel, readPicture} = place;
			const spacing = float(picture).div(rows).toVar();
			const grass = float(0).toVar();
			const [dx, dy] = [dFdx(uv).toVar(), dFdy(uv).toVar()];

			If(cover.lessThan(0.6).and(pixel.lessThan(look.fade?.[1] ?? Partmoor.FIELD.fade[1])), () => {
				const seen = readPicture(dx, dy).toVar();

				grass.assign(smoothstep(0, 0.1, seen.g.sub(seen.r)).mul(green));
			});

			return Partmoor.fieldNodes(TSL, getNoises()).fieldClose({
				...soaked(place, soak), grass, run: vec2(uv.x.mul(rows).sub(top).mul(spacing), uv.y.mul(picture).mul(hand)).toVar()
			}, {...look, spacing});
		},
		getUsual: () => ({...Partmoor.SOIL, ...Partmoor.FIELD}) as ReturnType<Recipe['getUsual']>,
		getPicture: (near, {uv, hand}, {picture, rows, top, bumps}) => ({
			flat: near.near.mul(float(1).sub(bumps)),
			shift: vec2(near.run.x.div(picture).add(float(top).div(rows)), near.run.y.mul(hand).div(picture)).sub(uv)
		})
	},
	// Two tracks of wheels
	track: {
		isLight: true,
		draw(place, {bumps, gauge, soak, ...look}: any) {
			const {uv, hand} = place;
			const width = getRoadWidth(uv).toVar();
			const size = vec2(width, width.div(SandRoadStretch).mul(hand)).toVar();
			const run = vec2(uv.x.sub(0.5), uv.y).mul(size).toVar();
			const near = Partmoor.fieldNodes(TSL, getNoises()).trackClose({...soaked(place, soak), run}, {...look, gauge: width.sub(TrackMargin).min(gauge)});

			return {...near, moved: near.run.sub(run).div(size)};
		},
		getUsual: () => ({...Partmoor.SOIL, ...Partmoor.TRACK}) as ReturnType<Recipe['getUsual']>,
		getPicture: (near, _, {bumps}) => ({shift: near.moved, flat: near.near.mul(float(1).sub(bumps))})
	},
	// `shore`: up to that high above the sea waves have washed it flat, and from there on not at all. Meters
	sand: {
		isLight: true, isMarked: true,
		draw: (place, {shore, bumps, soak, ...look}: any) => Partmoor.sandNodes(TSL, getNoises()).sandClose({
			...soaked(place, soak), washed: smoothstep(shore[0], shore[1], place.height).oneMinus()
		}, look),
		getUsual: () => ({...Partmoor.SAND as ReturnType<Recipe['getUsual']>, shore: [0, 0]}),
		getPicture: (near, {at, toUV}, {bumps}) => ({shift: toUV(near.at.sub(at)), flat: near.near.mul(float(1).sub(bumps))})
	},
	// Grains, stones and pits of old concrete (#1464): its joints, broken edges and cracks are off in config.json, the drawn ground has joints of its own
	concrete: {
		draw: (place, look) => ({...Partmoor.concreteNodes(TSL, getNoises()).concreteClose(forPartmoor(place), look), water: float(0)}),
		getUsual: () => ({...Partmoor.CONCRETE.close, waterRoughness: Partmoor.CONCRETE.floor.waterRoughness}) as ReturnType<Recipe['getUsual']>
	},
	// `plain`: what its picture is on average, as light
	woodland: {
		isLight: true,
		draw: (place, {plain, soak, ...look}: any) => Partmoor.woodlandNodes(TSL, getNoises()).woodlandClose(soaked(place, soak), look),
		getUsual: () => Partmoor.WOODLAND as ReturnType<Recipe['getUsual']>,
		getPicture: (near, {at, toUV}) => ({shift: toUV(near.at.sub(at))})
	}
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
function findGrounds(id: any, ofRoads: boolean, land: TerrainKind = 'natural'): {ids: number[]; recipe: CloseRecipe; look: string}[] {
	const open = getOpenRecipes(location.search).filter(recipe => Boolean(Recipes[recipe].isOfRoads) === ofRoads);

	return GroundMaterials.filter(({close, ids, terrain}) => close && open.includes(close.recipe) && (id ? ids.length > 0 : terrain.includes(land)))
		.flatMap(({close: {recipe, look}, ids}) => typeof look === 'string' ? [{ids, recipe, look}] :
			ids.map(one => ({ids: [one], recipe, look: look[one]})));
}

/**
 * Grains for standing or lying concrete that is drawn elsewhere and not as a ground of the catalog: the walls of ditches, and the concrete of
 * harbours on a phone. `closeGround.concrete.<name>` over `all` of it; null where the recipe is off
 */
export function getConcreteLook(name: 'ditch' | 'quay'): (Look & {quality: string}) | null {
	if (!getOpenRecipes(location.search).includes('concrete')) {
		return null;
	}

	const {all, phone, [name]: own} = config.closeGround.concrete as any;
	const low = isLow();

	return {quality: low ? 'low' : 'high', ...all, ...own, ...(low && phone)};
}

/** The grains of a wall of concrete. place: meters along it and up, not far from 0. May stand inside an If(), as long as its derivatives are made outside */
export function getCloseWall(place: GroundPlace): {[name: string]: any} | null {
	const look = getConcreteLook('ditch');

	return look && Partmoor.concreteNodes(TSL, getNoises()).concreteClose({...place, grit: getGrit()}, look);
}

/** Is there anything of it on a road? Asked before what it has to be told is worked out */
export const hasCloseRoad = (): boolean => findGrounds(true, true).length > 0;

/** From meters on the ground to the UV there, whichever way the picture lies: by how both change to the next pixels. hand: -1 where it lies mirrored */
function getWayToUV(uv: any, {dx, dy}: GroundPlace): {toUV(meters: any): any; hand: any} {
	const [x, y] = [dFdx(uv).toVar(), dFdy(uv).toVar()];
	const area = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).toVar();
	const share = select(area.abs().greaterThan(1e-12), area.reciprocal(), 0).toVar();

	return {
		toUV: meters => x.mul(meters.x.mul(dy.y).sub(meters.y.mul(dy.x)).mul(share)).add(y.mul(meters.y.mul(dx.x).sub(meters.x.mul(dx.y)).mul(share))),
		hand: select(x.x.mul(y.y).sub(x.y.mul(y.x)).mul(area).lessThan(0), -1, 1).toVar()
	};
}

/**
 * Inside `Fn`, outside any `If()`, before the ground itself is drawn. Null where none of that material's grounds has a recipe that is on.
 * id: which texture it is, or null for the ground under everything
 */
export function getCloseGround(id: any, ground: GroundPlace, state: CloseState): CloseGround {
	const found = findGrounds(id, Boolean(state.road), state.land);

	if (!found.length) {
		return null;
	}

	const {view, slope, getCover, uv, grass, trodden, getPressed, height, readPicture} = state;
	const low = isLow();
	const spot = getClosePlace(state, ground);
	// The ground of a recipe is level: on a slope one looks at it so much more or less aslant
	const lean = (v: any): any => vec3(v.x, v.y.sub(slope.dot(v.xz)), v.z);
	const toEye = lean(cameraPosition.sub(positionWorld).normalize()).toVar();
	const toSun = lean(view.sun).toVar();

	const way = uv && found.some(({recipe}) => Recipes[recipe].getPicture) ? getWayToUV(uv, spot) : null;

	// once for all of them: reading the snow costs more than most of what follows
	const hidden = getCover().max(spot.seam).toVar();

	const all = [...new Set(found.map(({recipe}) => recipe))].map((recipe): CloseGround => {
		const {draw, getUsual, getPicture, isMarked, isLight} = Recipes[recipe];
		const usual = getUsual();
		const grounds = found.filter(one => one.recipe === recipe).map(({ids, look}) => ({
			is: id ? ids.map(one => id.equal(one)).reduce((a, b) => a.or(b)) : null, look: getLook(recipe, look, low)
		}));
		const names = [...new Set(grounds.flatMap(({look}) => Object.keys(look)))];
		const isHere = id ? grounds.map(({is}) => is).reduce((a, b) => a.or(b)) : null;
		const place = {
			at: spot.at, dx: spot.dx, dy: spot.dy, pixel: spot.pixel, grit: getGrit(), view: toEye, sun: toSun, wetness: view.wetness,
			cover: isHere ? select(isHere, hidden, 1) : hidden, ...(grass && {grass}), ...(getPressed && isMarked && {pressed: getPressed()}),
			...(getPicture && way && {uv, ...way, readPicture}), ...(height && {height})
		};
		const look = {
			quality: low ? 'low' : 'high', ...Object.fromEntries(names.map(name => [name, pickNumber(grounds, name, usual, trodden)]))
		} as Record<string, any>;
		const near = draw(place, look, state.road);
		const read = way && getPicture?.(near, place, look);
		const color = low ? near.color : near.color.mul(mix(1, near.lit, view.sunlit.mul(SunShare)));
		// the materials of pictures mix in sRGB, a wood under everything is light already
		const toMaterial = isLight && id ? toSRGB : (v: any): any => v;

		return {
			shift: near.at.sub(spot.at),
			color: toMaterial(color),
			wetRoughness: (dry): any => mix(dry.add(near.roughness), usual.waterRoughness, near.water),
			slope: near.slope, water: near.water, near: near.near, ...(state.road && {road: near.road, paint: near.paint}),
			picture: read ? {uv: read.shift, dx: read.dx ?? vec2(0), dy: read.dy ?? vec2(0), flat: read.flat ?? near.near} : null,
			...(look.plain && {plain: {color: toMaterial(look.plain), share: near.bare}})
		};
	}).reduce((all, one) => ({
		// a pixel is of one ground only, the others are as if they were not there. Roads have one recipe
		...one, shift: all.shift.add(one.shift), color: all.color.mul(one.color), slope: all.slope.add(one.slope), water: all.water.max(one.water),
		near: all.near.max(one.near), plain: all.plain ?? one.plain,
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
 * `lush`, only where it is told: how much greener the land is, 0 to 1 (islandGround.ts).
 * The same for the ground under everything. Also gives what `groundSoil` of partmoor is to be told instead of `ground`: where to read its pictures,
 * and where grass grows, which has been worked out here already
 */
export function getCloseLand(
	ground: GroundPlace, state: Omit<CloseState, 'grass' | 'trodden'>, profile: PartmoorSoilProfile, noises: any, lush: any = null
): {close: CloseGround | null; input: {ground: GroundPlace; grown?: any}} {
	const isClose = findGrounds(null, false, 'natural').length > 0;

	if (!isClose && !lush) {
		return {close: null, input: {ground}};
	}

	const grown = Partmoor.groundSoilCover(TSL, {ground}, profile, noises);

	if (lush) {
		// `getLushCover` of grassLand.ts
		const left = grown.cover.div(profile.cover).oneMinus().toVar();

		grown.cover = left.sub(left.pow3().mul(WornLeft)).mul(lush).add(left.oneMinus()).mul(profile.cover).toVar();
	}

	if (!isClose) {
		return {close: null, input: {ground, grown}};
	}

	const close = getCloseGround(null, ground, {
		...state, grass: grown.cover, trodden: grown.trodden,
		getCover: () => state.getCover().max(smoothstep(Lawn[0], Lawn[1], grown.cover))
	});

	return {close, input: {ground: {...ground, at: ground.at.add(close.shift).toVar()}, grown}};
}
