import {float, floor, Fn, fract, If, Loop, max, mix, select, smoothstep, step, vec2, vec3} from 'three/tsl';
import {groundHash, groundNoise, paintLine} from "~/app/three/groundNodes";

/**
 * How the asphalt of a street has aged (#282), in meters along and across the road, so that it follows the bends.
 * Rules in docs/map-rules.md. Everything thinner than a pixel fades by its share of it, so nothing flickers far away
 */

/** Wheels run this far from the middle of a lane */
const WheelReach = 0.78;
const Section = 46;
const Trench = 52;
const Repair = 13;
const LongCrack = 27;
const CrossCrack = 11;
/** Cracks are not looked for where a pixel covers more than this */
const CrackPixel = 0.3;

export interface RoadPlace {
	/** Meters from the left edge, meters along */
	road: any;
	/** Meters to the nearest edge */
	edge: any;
	/** Differs from street to street, a whole number */
	seed: any;
	/** 1: a road with lanes and much traffic, 0: an alley */
	busy: any;
	laneMeters: number;
	/** Meters one pixel covers */
	pixel: any;
	amount: RoadAmount;
	/** Also say what the layer close to the camera has to know (closeGround.ts) */
	isClose?: boolean;
}

/** How much there is of each on this kind of road: `materials.roadWear` and `motorwayWear` of config.json. 1: as an old street has it, 0: none */
export interface RoadAmount {
	/** How differently the pieces it was paved in are worn */
	piece: any;
	/** Tar in the seams between them */
	seam: any;
	track: any;
	oil: any;
	/** Filled holes and trenches */
	repair: any;
	/** Cracks, and the tar poured into them */
	crack: any;
	/** Crumbled edge with dust on it, see `getRoad` */
	edge: any;
}

export interface RoadWear {
	/** Times the color of the asphalt */
	tone: any;
	/** Where wheels run, 0..1: the first to hold water */
	track: any;
	/** How smooth they made it there, 0..1 */
	polish: any;
	/** Tar in cracks and along repairs, 0..1 */
	tar: any;
	/** Cracks nobody has filled, 0..1 */
	crack: any;
	/** Repairs have finer stones than the road, 0..1 */
	repair: any;
	/** Only if it was asked for, see `RoadPlace.isClose` */
	close?: {
		/** Where the net of cracks is, 0..1 */
		net: any;
		/** The nearest repair: meters to its border, negative inside; which way those grow, across and along the road; 0..1, how new it is */
		mend: {edge: any; way: any; fresh: any};
	};
}

/** Meters: no repair near */
const NoMend = 9;

/** Distance to the border between cells of about one unit: the net of cracks in tired asphalt */
const cellBorder = Fn(([p]: any[]) => {
	const cell = floor(p).toVar();
	const inside = fract(p).toVar();
	const nearest = float(8).toVar();
	const second = float(8).toVar();

	Loop(9, ({i}: any) => {
		const step = vec2(float(i.mod(3)).sub(1), float(i.div(3)).sub(1)).toVar();
		const id = cell.add(step).toVar();
		const point = step.add(vec2(groundHash(id), groundHash(id.add(vec2(71, 113)))).mul(0.8).add(0.1));
		const distance = point.sub(inside).length().toVar();

		second.assign(second.min(distance.max(nearest)));
		nearest.assign(nearest.min(distance));
	});

	return second.sub(nearest);
}).setLayout({name: 'roadCellBorder', type: 'float', inputs: [{name: 'p', type: 'vec2'}]});

/** Distance to the border of a rectangle, negative inside. way: in which direction it grows there */
const toBox = (at: any, center: any, half: any): {border: any; getWay(): any} => {
	const outside = at.sub(center).abs().sub(half);

	return {
		border: max(outside.x, outside.y),
		getWay: () => select(outside.x.greaterThan(outside.y), vec2(at.x.sub(center.x).sign(), 0), vec2(0, at.y.sub(center.y).sign()))
	};
};

export function getRoadWear({road, edge, seed, busy, laneMeters, pixel, amount, isClose}: RoadPlace): RoadWear {
	const soft = pixel.max(0.015).toVar();
	// An alley is paved in one go, a big road lane by lane
	const lane = floor(road.x.div(laneMeters)).toVar();
	const strip = lane.mul(busy).add(seed.mul(37)).add(500).toVar();
	const hash = (cell: any, salt: number): any => groundHash(vec2(strip.add(salt * 101), cell.add(salt * 7)));
	// Repairs differ from lane to lane everywhere
	const own = lane.add(seed.mul(37)).add(4000).toVar();
	const laneHash = (cell: any, salt: number): any => groundHash(vec2(own.add(salt * 101), cell.add(salt * 7)));
	const tone = float(1).toVar();
	const tar = float(0).toVar();
	const crack = float(0).toVar();
	const repair = float(0).toVar();

	// Paved piece by piece: each has its own length and age, with a seam between them
	const piece = floor(road.y.div(Section)).toVar();
	const seam = road.y.sub(piece.mul(Section)).sub(hash(piece, 1).mul(0.6).add(0.2).mul(Section))
		.add(groundNoise(road.mul(1.3)).sub(0.5).mul(0.06)).toVar();
	const age = hash(piece.mul(2).add(step(0, seam)), 2).toVar();

	tone.mulAssign(mix(1, mix(0.84, 1.13, age), amount.piece));
	tar.assign(paintLine(seam.abs(), 0.015, pixel).mul(0.6).mul(amount.seam));

	// Repairs. The newer ones are nearly black, the old ones paler than the road
	const near = isClose ? {net: float(0).toVar(), mend: {edge: float(NoMend).toVar(), way: vec2(1, 0).toVar(), fresh: float(0.5).toVar()}} : null;
	const mend = ({border, getWay}: ReturnType<typeof toBox>, exists: any, newness: any): void => {
		const inside = smoothstep(soft.negate(), soft, border).oneMinus().mul(exists).toVar();

		tone.assign(mix(tone, mix(1.14, 0.68, smoothstep(0.25, 0.75, newness)), inside));
		repair.assign(max(repair, inside));
		tar.assign(max(tar.mul(inside.oneMinus()), paintLine(border.abs(), 0.022, pixel).mul(exists)));

		if (near) {
			If(exists.greaterThan(0.5).and(border.lessThan(near.mend.edge)), () => {
				near.mend.edge.assign(border);
				near.mend.way.assign(getWay());
				near.mend.fresh.assign(newness);
			});
		}
	};

	If(amount.repair.greaterThan(0), () => {
		// Frayed a little, cut by a saw all the same
		const frayed = road.add(vec2(groundNoise(road.mul(2.1)), groundNoise(road.mul(2.1).add(50))).sub(0.5).mul(0.025)).toVar();

		// A trench for pipes, along the road
		const ditch = floor(road.y.div(Trench)).toVar();
		const ditchHalf = vec2(laneHash(ditch, 3).mul(0.18).add(0.28), laneHash(ditch, 4).mul(14).add(7)).toVar();

		mend(
			toBox(
				vec2(frayed.x.sub(lane.mul(laneMeters)), frayed.y.sub(ditch.mul(Trench))),
				vec2(mix(0.9, laneMeters - 0.9, laneHash(ditch, 5)), mix(ditchHalf.y.add(1), ditchHalf.y.oneMinus().add(Trench - 2), laneHash(ditch, 6))),
				ditchHalf
			),
			step(laneHash(ditch, 7), mix(0.42, 0.2, busy).mul(amount.repair)),
			laneHash(ditch, 8)
		);

		// Holes that were filled: squares, in an alley also cuts across it to a house
		const hole = floor(road.y.div(Repair)).toVar();
		const isCut = step(laneHash(hole, 9), mix(0.4, 0.1, busy)).toVar();
		const holeHalf = mix(
			vec2(laneHash(hole, 10).mul(0.55).add(0.4), laneHash(hole, 11).mul(1.9).add(0.5)), vec2(laneMeters * 0.5, 0.3), isCut
		).toVar();
		const holePlace = vec2(laneHash(hole, 12), laneHash(hole, 13));

		mend(
			toBox(
				vec2(frayed.x.sub(lane.mul(laneMeters)), frayed.y.sub(hole.mul(Repair))),
				mix(holeHalf.add(0.15), vec2(laneMeters, Repair).sub(holeHalf).sub(0.15), holePlace),
				holeHalf
			),
			step(laneHash(hole, 14), mix(0.36, 0.3, busy).mul(amount.repair)),
			laneHash(hole, 15)
		);
	});

	const whole = repair.oneMinus().toVar();

	// Two tracks in each lane, and oil drips between them
	const inLane = road.x.sub(lane.add(0.5).mul(laneMeters)).add(groundNoise(vec2(road.y.div(19), lane.add(seed))).sub(0.5).mul(0.3)).toVar();
	const track = smoothstep(0.12, 0.5, inLane.abs().sub(WheelReach).abs()).oneMinus()
		.mul(groundNoise(road.mul(vec2(1.7, 0.09))).mul(0.5).add(0.6)).mul(mix(0.45, 1, busy)).mul(whole).toVar();
	const oil = smoothstep(0.05, 0.4, inLane.abs()).oneMinus()
		.mul(smoothstep(0.35, 0.8, groundNoise(road.mul(vec2(2.2, 0.5)).add(90)))).mul(mix(0.5, 1, busy)).mul(whole);

	const polish = track.mul(amount.track).toVar();

	tone.mulAssign(polish.mul(0.17).oneMinus().mul(oil.mul(0.16).mul(amount.oil).oneMinus()));

	If(pixel.lessThan(CrackPixel).and(amount.crack.greaterThan(0)), () => {
		const tired = smoothstep(0.3, 0.85, age).toVar();
		// Filled with tar: winding black bands along the road and across a lane
		const run = floor(road.y.div(LongCrack)).toVar();
		const along = fract(road.y.div(LongCrack)).toVar();
		const bend = groundNoise(vec2(road.y.div(2.3), strip)).sub(0.5).mul(0.55)
			.add(groundNoise(vec2(road.y.div(0.45), strip.add(9))).sub(0.5).mul(0.13));
		const longLine = road.x.sub(lane.mul(laneMeters)).sub(hash(run, 16).mul(laneMeters - 1).add(0.5)).add(bend).abs();
		const longEnds = smoothstep(0, 0.03, along.sub(hash(run, 17).mul(0.4)))
			.mul(smoothstep(0, 0.03, hash(run, 18).mul(0.4).add(0.6).sub(along)));
		const cross = floor(road.y.div(CrossCrack)).toVar();
		const crossBend = groundNoise(vec2(road.x.div(0.9), cross.add(strip.mul(3)))).sub(0.5).mul(0.7)
			.add(groundNoise(vec2(road.x.div(0.25), cross.add(strip.mul(5)))).sub(0.5).mul(0.12));
		const crossLine = road.y.sub(cross.mul(CrossCrack)).sub(hash(cross, 19).mul(CrossCrack - 2).add(1)).add(crossBend).abs();
		const crossEnds = step(hash(cross, 20).mul(1.6).sub(0.6), fract(road.x.div(laneMeters)));
		const width = groundNoise(road.mul(1.6).add(33)).mul(0.018).sub(0.009).toVar();
		const bands = max(
			paintLine(longLine.add(width), 0.028, pixel).mul(longEnds).mul(step(hash(run, 21), tired.mul(0.7).add(0.1).mul(amount.crack))),
			paintLine(crossLine.add(width), 0.026, pixel).mul(crossEnds).mul(step(hash(cross, 22), tired.mul(0.7).add(0.1).mul(amount.crack)))
		);

		tar.assign(max(tar, bands.mul(whole)));

		// Beside the gutter, and nets of small ones where the wheels press
		const gutter = edge.sub(0.42).add(groundNoise(vec2(road.y.div(0.7), seed)).sub(0.5).mul(0.24)).abs();
		const bent = road.add(vec2(groundNoise(road.mul(3)), groundNoise(road.mul(3).add(20))).mul(0.12)).toVar();
		const net = smoothstep(0.55, 0.68, groundNoise(vec2(road.x.div(1.6).add(strip), road.y.div(3.4)))
			.mul(0.75).add(tired.mul(0.25)).sub(smoothstep(0.35, 0.75, inLane.abs().sub(WheelReach).abs()).mul(0.3))).mul(amount.crack.min(1)).toVar();

		crack.assign(paintLine(gutter, 0.005, pixel).mul(step(0.55, groundNoise(vec2(road.y.div(6), seed.add(70))))).mul(amount.crack.min(1)));

		If(net.greaterThan(0.01).and(pixel.lessThan(0.04)), () => {
			// Distance between the cells, brought back to meters
			crack.assign(max(crack, paintLine(cellBorder(bent.div(0.17)).mul(0.085), 0.005, pixel).mul(net)));
		});

		crack.mulAssign(whole);
		near?.net.assign(net.mul(whole));
	});

	return {tone, track, polish, tar, crack, repair, ...(near && {close: near})};
}

/** Bitumen that was poured, not rolled */
export const TarColor = vec3(0.12, 0.118, 0.115);
