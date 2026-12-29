/** ?debug (#458). No three.js here: the old parts of the app ask it too */
import type ThreeRenderSystem from "./ThreeRenderSystem";

export const pickMode: {
	/** A click or a tap on the ground shows its material; while off, a click takes the mouse as always */
	isOn: boolean;
	/** The new engine when it draws; the old one has no such thing */
	renderer: ThreeRenderSystem | null;
} = {isOn: false, renderer: null};
