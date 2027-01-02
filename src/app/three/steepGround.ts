import {float, fract, If, mix, select, smoothstep, vec2, vec3} from 'three/tsl';
import {getGroundPlace, groundNoise, groundTexture} from './groundNodes';

/** Where the two rock pictures are in LandPictures, and how light each is on average */
const CliffLayer = 7;
const LayeredLayer = 8;
const CliffLight = 0.55;
const LayeredLight = 0.45;
/** The concrete picture in LandPictures, and how light it is on average */
const ConcreteLayer = 0;
const ConcreteLight = 0.55;
/** The weeds picture in LandPictures, for the plants in the lattice */
const WeedsLayer = 4;
const WeedsLight = 0.3;
/** From the middle of one beam of the lattice to the next, and half the width of a beam. Meters */
const LatticeSize = 2.2;
const BeamHalf = 0.2;
/** A retaining wall: the height of one pour, and from one drain hole to the next. Meters */
const LiftHeight = 1.8;
const HoleSpacing = 2;
/** The diamonds of a rockfall net. Meters */
const NetSize = 0.45;

/** Rise per meter: from about here on no paving stays on a slope, and it is a wall of concrete whatever lies above it (#1207) */
export const PavedUpTo = 0.9;
/** and so much around it, here more and there less */
export const PavedRagged = 0.3;

/** What lies on the ground is laid from above too. On a slope like a wall it would be pulled into stripes: there the wall below it shows */
export const isTooSteepToPave = (at: any, slope: any): any =>
	slope.length().add(groundNoise(at.div(3.1).add(51)).sub(0.5).mul(PavedRagged)).greaterThan(PavedUpTo);

/**
 * Steep land (#283): a picture laid from above is pulled into stripes there, so rock and bare earth are laid from
 * the two sides instead. at: place in meters, height: meters, slope: rise per meter towards x and z,
 * usage: 1 where the ground is built on, fading to 0 beside it: a steep cut there is held by concrete.
 * age: what years do to the color of a wall (`GroundTones.ageWall`), null for nothing. Returns the color (sRGB), how much of it is steep, and how much of that is made by people.
 */
export function getSteepGround(land: any, at: any, height: any, slope: any, usage: any, age: (wall: {at: any; pixel: any; facing: any}) => any = (): null => null): {color: any; amount: any; wall: any} {
	// The wall facing x shows z and height, the wall facing z shows x and height
	const alongX = getGroundPlace(vec2(at.y, height).toVar());
	const alongZ = getGroundPlace(vec2(at.x, height).toVar());
	// A wide ragged way from one to the other, so there is no line
	const steepness = slope.length().add(groundNoise(at.div(13).add(27)).sub(0.5).mul(0.35))
		.add(groundNoise(at.div(3.1).add(51)).sub(0.5).mul(0.15));
	const amount = smoothstep(0.45, 1.1, steepness).mul(smoothstep(0.75, 0.95, usage).oneMinus().max(smoothstep(0.65, 0.85, steepness))).toVar();
	const color = vec3(0).toVar();
	const wall = float(0).toVar();

	If(amount.greaterThan(0), () => {
		const weights = slope.mul(slope).toVar();
		const facingX = weights.x.div(weights.x.add(weights.y).max(0.0001)).toVar();
		// Only the light and dark of the pictures is used: the whole wall is one kind of stone
		const picture = (layer: number, size: number, average: number): any => mix(
			groundTexture(land, layer, alongZ, size), groundTexture(land, layer, alongX, size), facingX
		).rgb.dot(vec3(0.3, 0.6, 0.1)).div(average);
		// Where the rock lies in beds and where it is broken, in large patches
		const layered = smoothstep(0.4, 0.6, groundNoise(at.div(37).add(63)));
		const face = mix(picture(CliffLayer, 11, CliffLight), picture(LayeredLayer, 9, LayeredLight), layered);
		const stone = face.mul(mix(float(1), picture(CliffLayer, 2.7, CliffLight), 0.4));
		// Bare earth between the rock, in large patches
		const rocky = smoothstep(0.3, 0.7, groundNoise(at.div(21).add(14)).mul(0.6)
			.add(groundNoise(vec2(at.x.add(at.y).div(17), height.div(5))).mul(0.4))).toVar();
		const earth = vec3(0.49, 0.4, 0.29);
		const rock = vec3(0.45, 0.43, 0.39);
		// Too steep for earth to stay: there lie the rocks of bankFaces.ts, and what looks out between them is the same stone
		const bare = smoothstep(0.85, 1.25, steepness);

		color.assign(mix(earth, rock, rocky.max(bare)).mul(stone).mul(bare.mul(0.12).oneMinus()));

		// Beside roads and houses it is Taiwan's concrete and no natural cliff: a lattice with plants in it, or sprayed concrete
		const beside = smoothstep(0.03, 0.2, usage.add(groundNoise(at.div(6).add(91)).sub(0.5).mul(0.08))).toVar();

		If(beside.greaterThan(0), () => {
			const side = facingX.greaterThan(0.5);
			const along = select(side, at.y, at.x).toVar();
			const pixel = select(side, alongX.pixel, alongZ.pixel).toVar();
			const old = age({at: vec2(along, height), pixel, facing: vec3(slope.x.negate(), 1, slope.y.negate()).normalize()});
			const clean = picture(ConcreteLayer, 3, ConcreteLight);
			const concrete = (old ? old.mul(clean) : clean).toVar();
			// Water running down, in narrow dark stripes
			const streak = smoothstep(0.55, 0.85, groundNoise(vec2(along.div(0.7), height.div(9)))).mul(0.3);
			const growth = smoothstep(0.55, 0.75, groundNoise(vec2(along.div(2.6).add(7), height.div(1.9)))
				.mul(0.7).add(groundNoise(vec2(along, height).div(0.5)).mul(0.3))).toVar();
			const green = mix(vec3(0.25, 0.31, 0.15), vec3(0.4, 0.42, 0.21), groundNoise(vec2(along, height).div(0.35)));

			const sprayed = mix(vec3(0.57, 0.55, 0.5).mul(concrete).mul(groundNoise(vec2(along, height).div(1.4)).mul(0.25).add(0.87)),
				green, growth.mul(0.55));

			// Distance to the nearest beam, both ways
			const cell = fract(vec2(along, height.mul(1.25)).div(LatticeSize)).sub(0.5).abs().oneMinus().sub(0.5).mul(LatticeSize);
			const soft = pixel.max(0.02);
			const beam = smoothstep(soft.negate().add(BeamHalf), soft.add(BeamHalf), cell.x.min(cell.y)).oneMinus();
			// Far away the beams are thinner than a pixel: their share of the wall instead
			const share = float(1 - (1 - BeamHalf * 2 / LatticeSize) ** 2);
			const framed = mix(beam, share, smoothstep(0.25, 0.9, pixel));
			const planted = mix(mix(vec3(0.42, 0.36, 0.26), green, smoothstep(0.2, 0.6, groundNoise(vec2(along, height).div(0.8)))),
				green, growth);
			// Leaves and clumps seen close up: the light and dark of the weeds on the flat ground
			const leafy = planted.mul(picture(WeedsLayer, 1.6, WeedsLight));
			const lattice = mix(leafy, vec3(0.66, 0.64, 0.58).mul(concrete), framed);

			// A retaining wall: cast in lifts, with joints and a row of drain holes that leave a stain below
			const course = fract(height.div(LiftHeight)).mul(LiftHeight).toVar();
			const bay = fract(along.div(HoleSpacing)).sub(0.5).mul(HoleSpacing).toVar();
			const joint = smoothstep(soft, soft.add(0.05), course.min(fract(along.div(8)).mul(8))).oneMinus()
				.mul(smoothstep(0.1, 0.5, pixel).oneMinus());
			const hole = smoothstep(0.09, soft.add(0.11), vec2(bay, course.sub(0.6)).length()).oneMinus()
				.mul(smoothstep(0.1, 0.4, pixel).oneMinus());
			const seep = smoothstep(0.05, 0.2, bay.abs()).oneMinus().mul(smoothstep(0, 0.6, course).oneMinus())
				.mul(smoothstep(0.35, 0.65, groundNoise(vec2(along.div(HoleSpacing).add(19), height.div(LiftHeight)))));
			const retaining = mix(vec3(0.6, 0.59, 0.55).mul(concrete), green, growth.mul(joint).mul(0.8))
				.mul(joint.mul(0.3).oneMinus()).mul(seep.mul(0.35).oneMinus()).mul(hole.mul(0.7).oneMinus());

			// A rockfall net: thin wire in diamonds over the bare rock, rusty in places
			const wires = fract(vec2(along.add(height), along.sub(height)).div(NetSize)).sub(0.5).abs()
				.oneMinus().sub(0.5).mul(NetSize);
			const fine = pixel.max(0.004);
			const wire = mix(smoothstep(float(0.008), fine.add(0.01), wires.x.min(wires.y)).oneMinus(),
				float(0.07), smoothstep(0.02, 0.1, pixel));
			const netted = mix(mix(color, green, growth.mul(0.5)),
				mix(vec3(0.34, 0.35, 0.34), vec3(0.36, 0.22, 0.14), smoothstep(0.55, 0.8, groundNoise(at.div(4).add(33)))),
				wire);

			// Which of the four, in long stretches
			const made = mix(sprayed, lattice, smoothstep(0.48, 0.52, groundNoise(at.div(31).add(5))));
			const walled = mix(made, retaining, smoothstep(0.58, 0.62, groundNoise(at.div(43).add(71))));
			const built = mix(walled, netted, smoothstep(0.6, 0.64, groundNoise(at.div(29).add(38))));

			color.assign(mix(color, built.mul(streak.oneMinus()), beside));
			wall.assign(beside);
		});
	});

	return {color, amount, wall};
}
