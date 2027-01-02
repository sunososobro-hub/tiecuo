import * as config from "~/resources/config.json";

// The numbers and words of photo mode (#1405): `photo` of src/resources/config.json

export interface SelfieSettings {
	fov: number;
	/** Meters from the figure of the game to the camera, when it is in the picture too: nearest, farthest, at first */
	distance: [number, number, number];
	/** Meters over its feet: the camera, and what it looks at */
	height: number;
	look: number;
	/** Meters over the ground at least */
	clear: number;
	/** Where the figure stands in the picture, from its left edge, 0 to 1 */
	figure: number;
	/** Of the person: darkest and lightest */
	bright: [number, number];
	size: [number, number];
	/** Pixels asked of the camera, as it lies on its side: wide, high */
	camera: [number, number];
	/** 0 to 1: how much of skin that is nearly white is taken back */
	calm: number;
	/** The edge of the person while one looks: options of partmoor `cutout` */
	edge: Record<string, number | number[]>;
	/** The careful cut for the picture that is kept: options of partmoor `portrait` */
	still: {size: number; timeout: number; memory: number};
}

export interface PhotoSettings {
	/** Degrees from the bottom to the top of the picture: the closest and the widest */
	fov: [number, number];
	/** Small in the corner of every picture, under the name of the place */
	mark: string;
	file: string;
	selfie: SelfieSettings;
}

export const PhotoConfig = (config as unknown as {photo: PhotoSettings}).photo;

/** The slider goes from 0, the widest, to 1, the closest */
export const fovOf = (share: number, [close, wide]: [number, number] = PhotoConfig.fov): number =>
	wide + (close - wide) * Math.max(0, Math.min(1, share));

export const shareOf = (fov: number, [close, wide]: [number, number] = PhotoConfig.fov): number =>
	Math.max(0, Math.min(1, (fov - wide) / (close - wide)));
