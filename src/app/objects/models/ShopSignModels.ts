import earcut from 'earcut';
import signGlyphs from '~/resources/signGlyphs.json';
import {HouseBuilder} from "~/app/objects/models/HouseModels";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {ShopSign, ShopSigns} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

type Point = [number, number, number];

const Glyphs = signGlyphs as unknown as Record<string, number[][][]>;
const GlyphSize = 200;
const Frame = 0x8D9296;
const Half = HouseWidth / 2;
/** The board over the arcade, on the beam and a little below it */
const Board = {bottom: 2.72, top: 3.56, front: 0.24, margin: 0.12};
/** The sign that sticks out of the wall of the first floors */
const Blade = {x: -Half + 0.2, bottom: 4, char: 0.78, back: 0.12, thickness: 0.16};
const TextGap = 0.012;

/** Signs of the shops in ShopSigns, placed like a townhouse: the front wall is z = 0 and faces +z */
export default class ShopSignModels {
	public static getModels(): ModelSourceBuffers[] {
		return ShopSigns.map(sign => this.build(sign));
	}

	/** The board and the sign without lettering, for a short text of `chars` characters. This is what meshmoor holds */
	public static getBlank(chars: number, background: number): ModelSourceBuffers {
		const builder = new HouseBuilder(null);

		this.addBlank(builder, chars, background);

		return builder.build(this.getBoundingBox());
	}

	/** Only the lettering of one shop */
	public static getText(sign: ShopSign): ModelSourceBuffers {
		const builder = new HouseBuilder(null);

		this.addText(builder, sign);

		return builder.build(this.getBoundingBox());
	}

	private static getBoundingBox(): AABB3D {
		return new AABB3D(
			new Vec3(-Half, Board.bottom, 0),
			new Vec3(Half, Blade.bottom + 3 * Blade.char + 0.2, Blade.back + Blade.char + 0.1)
		);
	}

	private static build(sign: ShopSign): ModelSourceBuffers {
		const builder = new HouseBuilder(null);

		this.addBlank(builder, sign.short.length, sign.background);
		this.addText(builder, sign);

		return builder.build(this.getBoundingBox());
	}

	private static addBlank(builder: HouseBuilder, chars: number, background: number): void {
		const [left, right] = [-Half + Board.margin, Half - Board.margin];

		builder.addBox([left, Board.bottom, 0], [right, Board.top, Board.front], background, 1, 'b');

		const height = chars * Blade.char + 0.2;
		const [x0, x1] = [Blade.x - Blade.thickness / 2, Blade.x + Blade.thickness / 2];
		const [z0, z1] = [Blade.back, Blade.back + Blade.char + 0.1];

		builder.addBox([x0, Blade.bottom, z0], [x1, Blade.bottom + height, z1], background, 1, '');

		for (const y of [Blade.bottom + 0.2, Blade.bottom + height - 0.25]) {
			builder.addBox([Blade.x - 0.025, y, 0], [Blade.x + 0.025, y + 0.05, z0], Frame, 1, 'bf');
		}
	}

	private static addText(builder: HouseBuilder, {name, short, text}: ShopSign): void {
		const [left, right] = [-Half + Board.margin, Half - Board.margin];
		const step = Math.min(0.8, (right - left - 0.3) / name.length);
		const size = Math.min(step * 0.92, 0.66);

		Array.from(name).forEach((char, i) => {
			const x = (i - (name.length - 1) / 2) * step - size / 2;
			const y = (Board.bottom + Board.top - size) / 2;

			this.addGlyph(builder, char, size, (u, v) => [x + u, y + v, Board.front + TextGap], text);
		});

		const height = short.length * Blade.char + 0.2;
		const [x0, x1] = [Blade.x - Blade.thickness / 2, Blade.x + Blade.thickness / 2];
		const [z0, z1] = [Blade.back, Blade.back + Blade.char + 0.1];

		Array.from(short).forEach((char, i) => {
			const size = Blade.char * 0.9;
			const y = Blade.bottom + height - 0.1 - (i + 1) * Blade.char + (Blade.char - size) / 2;
			const z = (z0 + z1) / 2;

			this.addGlyph(builder, char, size, (u, v) => [x1 + TextGap, y + v, z + size / 2 - u], text);
			this.addGlyph(builder, char, size, (u, v) => [x0 - TextGap, y + v, z - size / 2 + u], text);
		});
	}

	private static addGlyph(
		builder: HouseBuilder, char: string, size: number, place: (u: number, v: number) => Point, color: number
	): void {
		for (const rings of Glyphs[char]) {
			const holes: number[] = [];
			let count = 0;

			for (const ring of rings.slice(0, -1)) {
				count += ring.length / 2;
				holes.push(count);
			}

			const flat = rings.flat();
			const triangles = earcut(flat, holes);
			const at = (i: number): Point => place(flat[i * 2] / GlyphSize * size, flat[i * 2 + 1] / GlyphSize * size);

			for (let i = 0; i < triangles.length; i += 3) {
				const [a, b, c] = triangles.slice(i, i + 3);
				const turn = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) -
					(flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1]);

				builder.addTriangle(turn > 0 ? [at(a), at(b), at(c)] : [at(a), at(c), at(b)], color);
			}
		}
	}
}
