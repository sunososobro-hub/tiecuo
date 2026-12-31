import * as THREE from 'three/webgpu';
import {dFdx, dFdy, dot, float, floor, fract, If, max, mix, normalWorldGeometry, select, smoothstep, step, texture, uniform, vec2, vec3, vec4} from 'three/tsl';
import {groundHash} from "~/app/three/groundNodes";
import ResourceLoader from "~/app/world/ResourceLoader";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

/**
 * Windows of the houses that do not all look alike (#1003): a curtain, a mirroring pane or one half open, by a number
 * of each window. One small picture for all of them, meshmoor `window_pane_variants_c` (four slots side by side)
 */
const Name = 'windowPanes';
/** Walls whose window is two panes side by side, and two panes one above the other */
const Wide: number[] = [
	ExtrudedTextures.FacadePlasterWindow, ExtrudedTextures.FacadeBlockWindow, ExtrudedTextures.FacadeTileWindow,
	ExtrudedTextures.FacadePebbleWindow, ExtrudedTextures.FacadeStoneWindow
];
const Tall: number[] = [ExtrudedTextures.FacadeBrickWindow, ExtrudedTextures.FacadeWoodWindow];
/** The glass in their pictures: left, foot, right, top, in shares of the picture. Read off the masks in the library */
const WideGlass = [0.265, 0.28, 0.735, 0.72];
const TallGlass = [0.312, 0.246, 0.688, 0.758];
/** A slot of the picture, its edge and what is in it, pixels */
const Slot = 128;
const Edge = 4.5;
const Inside = 119;
/** Pictures of the wall per pixel: from the first on the variants fade, from the second on a window is as it always was */
const Sharp = 0.02;
const Gone = 0.045;

interface Window {
	/** Texture id of the wall */
	id: any;
	/** UV of the wall, one unit is one picture */
	place: any;
	/** 1 on glass */
	glass: any;
	/** Color of the house, which tells one from the next */
	paint: any;
	/** sRGB, changed in place */
	color: any;
	/** How much of its color the glass keeps, changed in place */
	dim: any;
	/** Share of the usual reflection, changed in place */
	gloss: any;
}

export function createWindowPanes(): (window: Window) => void {
	const first = ResourceLoader.get(Name);
	const picture = new THREE.Texture(first);
	// stays 0 when the file does not come: then every window keeps its own glass
	const ready = uniform(0);
	const show = (image: any): void => {
		// another size needs another texture
		picture.dispose();
		picture.image = image;
		picture.needsUpdate = true;
		ready.value = 1;
	};

	picture.needsUpdate = true;

	if (typeof HTMLImageElement !== 'undefined' && first instanceof HTMLImageElement) {
		show(first);
	}

	ResourceLoader.onImageLoad(Name, show);

	return ({id, place, glass, paint, color, dim, gloss}: Window): void => {
		const isAny = (ids: number[]): any => ids.map(one => id.equal(one)).reduce((a, b) => a.or(b));
		const isTall = isAny(Tall);
		const box = select(isTall, vec4(...TallGlass), vec4(...WideGlass)).toVar();
		const size = box.zw.sub(box.xy).toVar();
		const dx = dFdx(place).toVar();
		const dy = dFdy(place).toVar();
		const fade = smoothstep(Sharp, Gone, max(dx.length(), dy.length())).oneMinus().mul(ready).toVar();

		If(glass.greaterThan(0.01).and(fade.greaterThan(0)).and(isTall.or(isAny(Wide))), () => {
			// the same near and far and wherever the map is moved to: nothing of it is counted from the camera
			const wall = floor(normalWorldGeometry.xz.mul(6).add(0.37));
			const house = dot(floor(paint.mul(255).add(0.5)), vec3(1, 3, 7));
			const pick = groundHash(floor(place).add(wall.mul(vec2(17, 43))).add(vec2(house.mod(97), house.mod(89)))).toVar();
			// 30 in 100 stay as they were, then 25 curtains, 25 mirroring, 20 half open
			const slot = step(0.55, pick).add(step(0.8, pick)).toVar();
			const amount = fade.mul(step(0.3, pick)).toVar();
			const local = fract(place).sub(box.xy).div(size).clamp(0, 1).toVar();
			const at = local.mul(Inside).add(Edge).add(vec2(slot.mul(Slot), 0)).div(vec2(Slot * 4, Slot));
			const scale = vec2(Inside / (Slot * 4), Inside / Slot).div(size);
			const seen = texture(picture, at).grad(dx.mul(scale), dy.mul(scale)).rgb;
			const isCurtain = slot.lessThan(0.5);
			const isMirror = slot.greaterThan(0.5).and(slot.lessThan(1.5));

			color.assign(mix(color, seen, glass.mul(amount)));
			// cloth is seen by its own color; the houses painted into the mirroring one stay faint behind the real reflection
			dim.assign(mix(dim, select(isCurtain, float(0.65), select(isMirror, float(0.25), float(0.4))), amount));
			// the open half has no pane to mirror anything
			gloss.assign(mix(gloss, select(isCurtain, float(0.6), select(isMirror, float(1), mix(float(0.8), float(0.05), step(0.5, local.x)))), amount));
		});
	};
}
