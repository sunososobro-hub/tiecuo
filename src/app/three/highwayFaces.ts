import * as THREE from 'three/webgpu';
import type {SignFace} from "~/lib/scenery/highwaySigns";

// The words on the signs of the freeways (#1440), all on one picture: what is near gets a place on it, the one furthest away gives its own up.
// What is on a plate is said in lib/scenery/highwaySigns.ts

const [Wide, High] = [2048, 1024];
/** Of the big green plates, and of the small ones in the last row: kilometres and limits */
const Big = {wide: 384, high: 256, columns: 5, rows: 3};
const Small = {wide: 128, high: 180, columns: 16, top: 768};
/** Pixels at its rim that the next plate does not see */
const Rim = 4;

const Colors = {green: '#0b6b43', km: '#0b6b43', speed: '#eef0ec'};
const Font = '"Noto Sans TC", "Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

/** Left, top, width and height on the picture, in parts of it */
export type Cell = [number, number, number, number];

interface Place {
	x: number;
	y: number;
	wide: number;
	high: number;
	key: string;
	/** When it was last asked for */
	at: number;
}

const isSmall = (face: SignFace): boolean => face.shape !== 'green';

/** The plum blossom around the number of a national road, drawn from five round petals */
function drawShield(pen: CanvasRenderingContext2D, x: number, y: number, size: number, ref: string): void {
	const [near, petal] = [size * 0.26, size * 0.245];
	const draw = (grow: number): void => {
		pen.beginPath();

		for (let i = 0; i < 5; i++) {
			const turn = Math.PI * (2 * i / 5 - 0.5);
			const [px, py] = [x + Math.cos(turn) * near, y + Math.sin(turn) * near];

			pen.moveTo(px + petal + grow, py);
			pen.arc(px, py, petal + grow, 0, Math.PI * 2);
		}

		pen.moveTo(x + near, y);
		pen.arc(x, y, near, 0, Math.PI * 2);
		pen.fill();
	};

	pen.fillStyle = '#ffffff';
	draw(0);
	pen.fillStyle = '#0b6b43';
	draw(-size * 0.035);
	pen.fillStyle = '#ffffff';
	draw(-size * 0.07);
	pen.fillStyle = '#16181a';
	pen.textAlign = 'center';
	pen.font = `900 ${size * (ref.length > 1 ? 0.36 : 0.52)}px ${Font}`;
	pen.fillText(ref, x, y + size * 0.02, size * 0.6);
}

function drawArrow(pen: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number): void {
	pen.save();
	pen.translate(x, y);
	pen.rotate(turn * Math.PI / 180);
	pen.fillStyle = '#ffffff';
	pen.beginPath();

	for (const [px, py] of [[0, -0.5], [0.34, -0.1], [0.2, -0.02], [0.1, -0.15], [0.1, 0.5], [-0.1, 0.5], [-0.1, -0.15], [-0.2, -0.02], [-0.34, -0.1]]) {
		pen.lineTo(px * size, py * size);
	}

	pen.fill();
	pen.restore();
}

/** One plate, with its top left corner at 0, 0 and so high */
export function drawFace(pen: CanvasRenderingContext2D, face: SignFace, high: number): void {
	pen.textBaseline = 'middle';

	for (const {x, y, wide, high: tall, text} of face.tabs) {
		pen.fillStyle = '#f4c61c';
		pen.fillRect(x * high, y * high, wide * high, tall * high);
		pen.fillStyle = '#16181a';
		pen.textAlign = 'center';
		pen.font = `800 ${tall * 0.72 * high}px ${Font}`;
		pen.fillText(text, (x + wide / 2) * high, (y + tall * 0.53) * high, (wide - 0.05) * high);
	}

	for (const {text, x, y, size, align, wide, color} of face.words) {
		pen.fillStyle = color ?? '#ffffff';
		pen.textAlign = align;
		pen.font = `${face.shape === 'green' ? 700 : 800} ${size * high}px ${Font}`;
		pen.fillText(text, x * high, y * high, wide * high);
	}

	face.shields.forEach(({x, y, size, ref}) => drawShield(pen, x * high, y * high, size * high, ref));
	face.arrows.forEach(({x, y, size, turn}) => drawArrow(pen, x * high, y * high, size * high, turn));
}

export default class HighwayFaces {
	public readonly texture: any;
	private readonly canvas: HTMLCanvasElement = document.createElement('canvas');
	private readonly pen: CanvasRenderingContext2D;
	private readonly places: Record<'big' | 'small', Place[]>;
	private time: number = 0;

	/** @param share of the full size, for phones */
	public constructor(private readonly share: number) {
		[this.canvas.width, this.canvas.height] = [Wide * share, High * share];
		this.pen = this.canvas.getContext('2d');

		const list = (columns: number, rows: number, wide: number, high: number, top: number): Place[] => Array.from({length: columns * rows}, (_, i) => ({
			x: i % columns * wide, y: top + Math.floor(i / columns) * high, wide, high, key: null, at: -1
		}));

		this.places = {big: list(Big.columns, Big.rows, Big.wide, Big.high, 0), small: list(Small.columns, 1, Small.wide, Small.high, Small.top)};
		this.texture = new THREE.CanvasTexture(this.canvas);
		this.texture.flipY = false;
		this.texture.colorSpace = THREE.SRGBColorSpace;
		this.texture.anisotropy = 8;
		// Plates of green without a word, for all that are further away than those with a place
		this.pen.fillStyle = Colors.green;
		this.pen.fillRect(0, 0, this.canvas.width, this.canvas.height);
	}

	/** How many plates there is room for */
	public static readonly room = {big: Big.columns * Big.rows, small: Small.columns};

	/**
	 * Gives the plates a place on the picture, the nearest first: null for those that are too many. What is there already stays where it is
	 */
	public place(faces: SignFace[]): (Cell | null)[] {
		this.time++;

		const wanted = new Map<string, Place>();
		const getList = (face: SignFace): Place[] => this.places[isSmall(face) ? 'small' : 'big'];
		let isNew = false;

		for (const face of faces) {
			const found = getList(face).find(({key}) => key === face.key);

			if (found) {
				found.at = this.time;
				wanted.set(face.key, found);
			}
		}

		for (const face of faces) {
			if (wanted.has(face.key)) {
				continue;
			}

			const oldest = getList(face).reduce((a, b) => b.at < a.at ? b : a);

			if (oldest.at === this.time) {
				continue;
			}

			oldest.key = face.key;
			oldest.at = this.time;
			wanted.set(face.key, oldest);
			this.draw(face, oldest);
			isNew = true;
		}

		if (isNew) {
			this.texture.needsUpdate = true;
		}

		return faces.map(face => {
			const place = wanted.get(face.key);

			if (!place) {
				return null;
			}

			const [wide, high] = HighwayFaces.getSize(face, place);

			return [(place.x + Rim) / Wide, (place.y + Rim) / High, (wide - 2 * Rim) / Wide, (high - 2 * Rim) / High];
		});
	}

	/** Pixels of the full size it covers of its place, with the rim */
	private static getSize(face: SignFace, {wide, high}: Place): [number, number] {
		return face.shape === 'speed' ? [wide, wide] : [wide, high];
	}

	private draw(face: SignFace, place: Place): void {
		const {pen, share} = this;
		const [wide, high] = HighwayFaces.getSize(face, place);

		pen.save();
		pen.scale(share, share);
		pen.beginPath();
		pen.rect(place.x, place.y, place.wide, place.high);
		pen.clip();
		pen.fillStyle = Colors[face.shape];
		pen.fillRect(place.x, place.y, place.wide, place.high);
		pen.translate(place.x + Rim, place.y + Rim);
		pen.scale((wide - 2 * Rim) / (face.wide * (high - 2 * Rim)), 1);
		drawFace(pen, face, high - 2 * Rim);
		pen.restore();
	}
}
