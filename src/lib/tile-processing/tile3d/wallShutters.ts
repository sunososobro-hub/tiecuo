import type {ShutterPlace} from "../../../../mapmoor/buildings";
import type {Building, Fitting} from "~/lib/tile-processing/tile3d/fittings";
import {Colors} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import type {WallRoom} from "~/lib/tile-processing/tile3d/wallAddons";

// A curtain, its box and its rails in the place of every rolling shutter that is painted on the plain blocks of the map (#1330). Where they
// are is worked out by mapmoor (`findWallPlaces`); here is which of them get one. Nothing is drawn by lot: the same front always gets the same

/** As the model hangs there (world/fittings/fittingModels.ts): to both sides of its middle, from the ground to the top of its box. Meters */
export const ShutterSize = {half: 1.85, height: 3.313};
/** A little wider than the painted one, or a line of it would show. The wall beside it is at least 25 cm wide */
const Beside = 0.04;
/** The ribs lie across: a narrow one is the same with shorter ribs, but they must not get much higher or lower */
const Narrowest = 0.35;
const Widest = 1.2;
const Lowest = 0.55;
const Highest = 1.3;
/** With less air before it nobody sees it, and its box would stand in the next house */
const LeastOut = 0.3;
/** The model is level and stands on the lower end of the ground: so deep its other end may be in there */
const MostRise = 0.2;
/** Painted ones start 8 cm over the ground. With more air below it there is a plinth, or nothing. So far down it may be covered */
const MostLift = 0.3;
const MostBuried = 0.3;

/** One draw for all colors: the shader (`materials.townhouse`) reads which one it is off the turn, which is the same after two whole rounds */
export const ColorTurn = Math.PI * 4;
/** ... for the corners of the model whose `uv.x` is so much higher: the curtain and the box, not the rails */
export const ManyColored = 8;
export const ShutterColors = Colors.shutter;

/** Only these panels are shutters: roofs of sheet metal have the same picture */
export const isShutter = (textureId: number, color: number): boolean => (
	textureId === ExtrudedTextures.RoofMetal && (ShutterColors as readonly number[]).includes(color)
);

interface Fit {
	wider: number;
	higher: number;
	/** From the place mapmoor gives down to the ground, meters */
	down: number;
}

/** How the model fills the place of a painted one, or why it cannot: then the painted one stays */
export function fitShutter({width, height, rise, out, lift, isCrossed, color}: ShutterPlace): Fit | string {
	const down = Math.max(0, lift);
	const [wider, higher] = [(width / 2 + Beside) / ShutterSize.half, (height + down) / ShutterSize.height];

	if (isCrossed) {
		return 'behind a sign';
	}

	if (out < LeastOut) {
		return 'against another wall';
	}

	if (rise > MostRise) {
		return 'on a slope';
	}

	if (lift > MostLift || lift < -MostBuried) {
		return 'not on the ground';
	}

	if (wider < Narrowest || wider > Widest || higher < Lowest || higher > Highest || !isShutter(ExtrudedTextures.RoofMetal, color)) {
		return 'not its size';
	}

	return {wider, higher, down};
}

/** They take their part of the wall in `room` */
export function chooseShutters(places: readonly ShutterPlace[], buildings: readonly Building[], room: WallRoom): Fitting[] {
	return places.flatMap((place): Fitting[] => {
		const fit = fitShutter(place);

		if (typeof fit === 'string') {
			return [];
		}

		const {piece, x, y, z, rotation, color} = place;
		const {wider, higher, down} = fit;
		const foot = y - down * room.scale;
		const half = ShutterSize.half * wider;

		room.take({piece, x, y: foot, z, rotation}, [half, half, 0, ShutterSize.height * higher]);

		return [{
			kind: 'shutter', x, y: foot, z, rotation: rotation + (ShutterColors as readonly number[]).indexOf(color) * ColorTurn,
			wider, higher, building: buildings[piece].id
		}];
	});
}
