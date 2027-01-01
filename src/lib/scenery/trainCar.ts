import type {GLBGeometry, GLBPart} from "~/app/objects/models/parseGLB";

// The cars of the scenery train (#1327) as they are drawn. In the library's files every door, lamp and kind of paint is a thing of
// its own, twenty-odd for one car. Here those that have no picture become two: what is solid, and the glass. What made them differ
// goes with the corners: how rough, which lamp, and how far a door carries them. No three.js here

/** What shines by itself, by the name of its material */
export const Lamps: Record<string, number> = {HeadLamp: 1, TailLamp: 2, LampStrip: 3};

export interface CarShape {
	position: Float32Array;
	normal: Float32Array;
	uv: Float32Array;
	/** Linear RGB, and how solid */
	tone: Float32Array;
	/** Meters an open door has moved it: out of the wall, along the car; then how rough it is and which of `Lamps` */
	look: Float32Array;
	index: Uint32Array;
}

/** The corners of these parts alone, as one shape */
export function joinParts(model: GLBGeometry, parts: GLBPart[]): CarShape {
	const places: Map<string, number> = new Map();
	const from: number[] = [];
	const look: number[] = [];
	const solid: number[] = [];
	const index: number[] = [];
	const pivots: number[][] = [];

	parts.forEach(({start, count, material, node, pivot = [0, 0, 0]}, part) => {
		const [out, along] = model.slides?.[node] ?? [[0, 0, 0], [0, 0, 0]];

		for (let i = start; i < start + count; i++) {
			const corner = model.indices[i];
			const key = `${part} ${corner}`;
			let place = places.get(key);

			if (place === undefined) {
				place = from.length;
				places.set(key, place);
				from.push(corner);
				// a part that turns is made around the middle it turns about
				pivots.push(pivot);
				look.push(out[0], along[2], material.roughness, Lamps[material.name] ?? 0);
				solid.push(material.color[3]);
			}

			index.push(place);
		}
	});

	const pick = (values: Float32Array, size: number): Float32Array => {
		const picked = new Float32Array(from.length * size);

		from.forEach((corner, i) => {
			for (let k = 0; k < size; k++) {
				picked[i * size + k] = values[corner * size + k];
			}
		});

		return picked;
	};
	const position = pick(model.position, 3);
	const color = pick(model.color, 3);
	const tone = new Float32Array(from.length * 4);

	from.forEach((_, i) => {
		pivots[i].forEach((middle, k) => position[i * 3 + k] -= middle);
		tone.set([color[i * 3], color[i * 3 + 1], color[i * 3 + 2], solid[i]], i * 4);
	});

	return {position, normal: pick(model.normal, 3), uv: pick(model.uv, 2), tone, look: new Float32Array(look), index: new Uint32Array(index)};
}

/** What a car falls into: all that stands still or slides in two shapes, and each thing with a picture of its own */
export function splitCar(model: GLBGeometry): {solid: CarShape; glass: CarShape | null; pictured: GLBPart[]} {
	const parts = model.parts.filter(({node}) => !/^bogie_/.test(node));
	const hasPicture = ({image, material}: GLBPart): boolean => !!(image || material.normal || material.surface);
	const glass = parts.filter(part => part.material.isBlended);

	return {
		solid: joinParts(model, parts.filter(part => !part.material.isBlended && !hasPicture(part))),
		glass: glass.length ? joinParts(model, glass) : null,
		pictured: parts.filter(hasPicture)
	};
}

/** One bogie, its frame and one of its axles; all of them are alike. Far away the axles are of one piece with the frame */
export function splitBogie(model: GLBGeometry): {frame: CarShape; axle: CarShape | null; axles: number[][]} {
	const of = (name: RegExp): GLBPart[] => model.parts.filter(({node}) => name.test(node));
	const frame = of(/^bogie_f$/);
	const axles = of(/^bogie_f_axle_\d$/);
	const first = axles.filter(({node}) => node === axles[0].node);

	return {
		frame: joinParts(model, frame),
		axle: axles.length ? joinParts(model, first) : null,
		axles: [...new Map(axles.map(({node, pivot}) => [node, pivot.map((at, k) => at - frame[0].pivot[k])])).values()]
	};
}
