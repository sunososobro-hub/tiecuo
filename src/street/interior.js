// What is inside one townhouse: walls, floors, stairs and furniture, decided by the house's own seed. Pure data, no three.js, so it can be tested with node.
// House coordinates: x across, the front is at z=0 and the house runs towards -z.
export const HALF = 2.25, DEPTH = 12, GROUND = 3.6, FLOOR = 3.3, CURB = .15, ARCADE = 3.2;
const WALL = .12, INNER = HALF - WALL, SLAB = .12, PARTITION = -8.6, DOOR = .55, STAIR = {z0: -7.8, z1: -4.2, width: 1, steps: 18};

/** width, depth, height of the furniture in meshmoor styles/modern/realistic (its front faces +z) */
export const SIZES = {
	double_bed: [1.68, 2.14, 1.16], wardrobe: [1.58, .8, 2.21], wardrobe_clothes: [1.34, .62, 1.96], bookcase: [1.64, .58, 2.55], shower_stall: [1.32, 1.32, 2.28],
	round_table: [1.62, 1.62, 1.24], kitchen_counter: [1.6, .84, 1.22], kitchen_cupboard: [1.38, .68, 2.2], buffet_table: [1.6, 1.12, 1.44], bar_counter: [1.6, 1.02, 1.43], bar_shelf: [1.64, .56, 2.55],
	folding_screen: [1.61, .24, 1.96], theatre_seat: [.66, .74, 1.05], grand_piano: [1.5, 1.66, 1.89], display_case: [1.3, .66, 1.07], costume_rack: [1.84, .62, 1.92], prop_trunk: [1.38, .78, .83],
	staff_locker: [1.36, .56, 2.05], laundry_cart: [1.22, .82, 1.05], cargo_crates: [1.48, 1.24, 1.96], towel_cart: [1.68, .8, 1.26], roll_cage: [1.21, .84, 1.8], luggage_pile: [1.46, .82, 1.27]
};

/** room type: [must have, may have] */
export const ROOMS = {
	雜貨店: [['bar_counter', 'bar_shelf'], ['display_case', 'bar_shelf', 'cargo_crates', 'roll_cage']],
	五金行: [['bar_counter', 'bar_shelf'], ['cargo_crates', 'roll_cage', 'display_case']],
	營區: [['staff_locker', 'prop_trunk'], ['staff_locker', 'cargo_crates']],
	派出所: [['bar_counter', 'staff_locker'], ['bookcase', 'staff_locker', 'prop_trunk']],
	服飾店: [['costume_rack', 'display_case'], ['costume_rack', 'folding_screen', 'wardrobe_clothes']],
	小吃店: [['round_table', 'kitchen_counter'], ['buffet_table', 'round_table', 'bar_shelf']],
	倉庫: [['cargo_crates', 'roll_cage'], ['cargo_crates', 'luggage_pile', 'prop_trunk', 'staff_locker']],
	客廳: [['round_table', 'display_case'], ['bookcase', 'folding_screen', 'theatre_seat', 'theatre_seat']],
	臥室: [['double_bed', 'wardrobe'], ['bookcase', 'prop_trunk', 'folding_screen']],
	書房: [['bookcase', 'bookcase'], ['round_table', 'theatre_seat', 'prop_trunk', 'display_case']],
	更衣間: [['wardrobe', 'costume_rack'], ['wardrobe_clothes', 'folding_screen', 'luggage_pile']],
	琴房: [['grand_piano'], ['theatre_seat', 'theatre_seat', 'bookcase']],
	廚房: [['kitchen_counter', 'kitchen_cupboard'], ['kitchen_cupboard', 'round_table', 'buffet_table']],
	浴室: [['shower_stall'], ['towel_cart', 'laundry_cart', 'staff_locker']],
	儲藏室: [['staff_locker', 'luggage_pile'], ['cargo_crates', 'laundry_cart', 'prop_trunk']]
};
const SHOPS = ['雜貨店', '五金行', '服飾店', '小吃店', '倉庫', '客廳'], UPPER_FRONT = ['臥室', '客廳', '書房', '更衣間', '琴房'], UPPER_BACK = ['浴室', '臥室', '廚房', '儲藏室', '書房'];

const PLASTER = ['#e8e2d4', '#dcd3bf', '#cfdcd2', '#d9c9c0', '#cdd6dd', '#e6dab0', '#c6b59c', '#efeeea'];
/** floor: [meshmoor texture, tint]; the pebbled concrete stands in for terrazzo */
const FLOORS = [['surface/concrete_pebble', '#ffffff'], ['surface/concrete_pebble', '#d9c4b0'], ['surface/concrete_pebble', '#c4d4c8'], ['surface/wood_strips', '#ffffff'], ['surface/wood_strips', '#c9a98a'], ['paving/dark_tiles', '#ffffff'], ['surface/wall_tile', '#e6ddcc'], ['surface/wall_tile', '#b8cdd0']];
const PLASTERED = 'surface/plaster', TIMBER = 'surface/wood_raw';

export function createRandom(seed) {
	let state = (seed % 2147483646 + 2147483646) % 2147483646 + 1;
	const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
	for (let i = 0; i < 3; i++) next();
	return next;
}

const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** `floors` are the letters of the upper floors from the bottom up: w wide window, t two windows, b balcony */
export function planInterior(floors, seed, shop) {
	const random = createRandom(seed), pick = list => list[Math.floor(random() * list.length)];
	const boxes = [], solids = [], surfaces = [], ramps = [], items = [], rooms = [], lamps = [];
	const box = (x0, x1, y0, y1, z0, z1, color, solid = true, texture = PLASTERED) => {
		if (x1 - x0 < .001 || y1 - y0 < .001) return;
		boxes.push({x0, x1, y0, y1, z0, z1, color, texture});
		if (solid) solids.push({x0, x1, y0, y1, z0, z1});
	};
	/** a wall across the house with rectangular holes [x0, x1, y0, y1] */
	const wall = (z0, z1, y0, y1, color, holes, half = INNER) => {
		const xs = [...new Set([-half, half, ...holes.flatMap(h => [h[0], h[1]])])].sort((a, b) => a - b);
		for (let i = 0; i + 1 < xs.length; i++) {
			let y = y0;
			for (const [, , from, to] of holes.filter(h => h[0] <= xs[i] && h[1] >= xs[i + 1]).sort((a, b) => a[2] - b[2])) {
				box(xs[i], xs[i + 1], y, y0 + from, z0, z1, color);
				y = y0 + to;
			}
			box(xs[i], xs[i + 1], y, y1, z0, z1, color);
		}
	};
	const levels = floors.length + 1, height = level => level ? GROUND + (level - 1) * FLOOR : CURB, top = GROUND + floors.length * FLOOR;
	/** the flight from `level` to the next one; sides take turns so one flight does not run into the next */
	const side = level => level % 2 ? 1 : -1;
	const strip = s => ({x0: s < 0 ? -INNER : INNER - STAIR.width, x1: s < 0 ? -INNER + STAIR.width : INNER});

	for (let level = 0; level < levels; level++) {
		const y = height(level), ceiling = level + 1 < levels ? height(level + 1) - SLAB : top - SLAB;
		const front = level === 0 ? -ARCADE - .2 : floors[level - 1] === 'b' ? -1.42 : -.32;
		const paint = pick(PLASTER), backPaint = pick(PLASTER), [floorTexture, ground] = pick(FLOORS);

		// floor, with a hole where the flight from below comes up
		if (level === 0) box(-INNER, INNER, CURB - .03, CURB, -DEPTH + WALL, front, ground, false, floorTexture);
		else {
			const hole = strip(side(level - 1)), rest = side(level - 1) < 0 ? [hole.x1, INNER] : [-INNER, hole.x0];
			for (const [x0, x1, z0, z1] of [[...rest, -DEPTH + WALL, front], [hole.x0, hole.x1, -DEPTH + WALL, STAIR.z0], [hole.x0, hole.x1, STAIR.z1, front]]) {
				box(x0, x1, y - SLAB, y, z0, z1, ground, false, floorTexture);
				surfaces.push({x0, x1, z0, z1, y});
			}
			// rails along the hole and across its far end
			const edge = side(level - 1) < 0 ? hole.x1 : hole.x0 - .06;
			box(edge, edge + .06, y, y + 1, STAIR.z0, STAIR.z1 - .5, '#c9a98a', true, TIMBER);
			box(hole.x0, hole.x1, y, y + 1, STAIR.z0 - .06, STAIR.z0, '#c9a98a', true, TIMBER);
		}
		if (level + 1 === levels) box(-INNER, INNER, top - SLAB, top - .01, -DEPTH + WALL, front, '#e9e7e0', false);      // the top floor's ceiling

		// side walls, the partition, the front and the back
		for (const s of [-1, 1]) box(s < 0 ? -HALF : INNER, s < 0 ? -INNER : HALF, level ? y - SLAB : 0, level ? ceiling + SLAB : GROUND, -DEPTH, front, paint);
		wall(PARTITION - WALL / 2, PARTITION + WALL / 2, y, ceiling, backPaint, [[-DOOR, DOOR, 0, 2.2]]);
		if (level === 0) {
			wall(front, -ARCADE, 0, GROUND, paint, [[-1.85, 1.85, 0, 2.9]], HALF);
			wall(-DEPTH, -DEPTH + WALL, 0, GROUND, backPaint, [[-1.7, -.5, 1, 2.4]], HALF);
		} else {
			const holes = {w: [[-1.2, 1.2, 1, 2.4]], t: [[-1.65, -.45, 1, 2.4], [.45, 1.65, 1, 2.4]], b: [[-1.2, 1.2, .12, 2.32]]}[floors[level - 1]];
			wall(front, front + WALL, y, ceiling, paint, holes);
			wall(-DEPTH, -DEPTH + WALL, y - SLAB, ceiling + SLAB, backPaint, [[.4, 1.6, 1.12, 2.52], [-1.55, -.85, 1.87, 2.47]], HALF);
		}

		// the flight up
		if (level + 1 < levels) {
			const {x0, x1} = strip(side(level)), rise = height(level + 1) - y, run = (STAIR.z1 - STAIR.z0) / STAIR.steps;
			ramps.push({x0, x1, z0: STAIR.z0, z1: STAIR.z1, y0: y, y1: y + rise});
			for (let i = 0; i < STAIR.steps; i++) {
				const z0 = STAIR.z0 + i * run, step = y + rise * (i + 1) / STAIR.steps;
				box(x0, x1, step - .2, step, z0, z0 + run, '#ffffff', false, TIMBER);
				const under = y + rise * i / STAIR.steps - .25;      // nobody walks through the side of the flight
				if (under > y + .4) solids.push({x0, x1, y0: y, y1: under, z0, z1: z0 + run});
			}
		}

		// what each room is, and its furniture
		const keep = [{x0: -.5, x1: .5, z0: PARTITION - 1, z1: STAIR.z1}, {x0: -.6, x1: .6, z0: front - 1.1, z1: front}];
		if (level + 1 < levels) keep.push({...strip(side(level)), z0: STAIR.z0 - .9, z1: STAIR.z1});
		if (level > 0) keep.push({...strip(side(level - 1)), z0: STAIR.z0, z1: STAIR.z1 + .9});
		const drawn = level ? pick(UPPER_FRONT) : pick(SHOPS), frontRoom = !level && shop || drawn;      // drawn either way: the rest of the house stays the same
		let backRoom = level ? pick(UPPER_BACK) : pick(['廚房', '儲藏室', '浴室']);
		if (backRoom === frontRoom) backRoom = '儲藏室';
		for (const [type, z0, z1] of [[frontRoom, PARTITION + WALL / 2, front], [backRoom, -DEPTH + WALL, PARTITION - WALL / 2]]) {
			rooms.push({level, type, y, x0: -INNER, x1: INNER, z0, z1});
			lamps.push({model: 'ceiling_lamp', x: 0, y: ceiling, z: (z0 + z1) / 2, turn: 0});
			const [must, may] = ROOMS[type], wanted = [...must, ...may.filter(() => random() < .55)];
			for (const model of wanted) place(model, y, {x0: -INNER, x1: INNER, z0, z1}, keep);
		}
	}

	/** Against a wall, its back to it; gives up after enough tries */
	function place(model, y, room, keep) {
		const [width, depth, tall] = SIZES[model];
		for (let attempt = 0; attempt < 60; attempt++) {
			const against = pick(['left', 'right', 'left', 'right', 'back', 'front']);
			const turn = {left: 90, right: -90, back: 0, front: 180}[against], sideways = against === 'left' || against === 'right';
			const w = sideways ? depth : width, d = sideways ? width : depth;
			if (w > room.x1 - room.x0 || d > room.z1 - room.z0) continue;
			const x = against === 'left' ? room.x0 + w / 2 : against === 'right' ? room.x1 - w / 2 : room.x0 + w / 2 + random() * (room.x1 - room.x0 - w);
			const z = against === 'back' ? room.z0 + d / 2 : against === 'front' ? room.z1 - d / 2 : room.z0 + d / 2 + random() * (room.z1 - room.z0 - d);
			const spot = {x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2};
			const roomy = {x0: spot.x0 - .05, x1: spot.x1 + .05, z0: spot.z0 - .05, z1: spot.z1 + .05};
			if (keep.some(k => overlaps(spot, k)) || items.some(o => o.y === y && overlaps(roomy, o.spot))) continue;
			items.push({model, x, y, z, turn, spot});
			solids.push({...spot, y0: y, y1: y + tall});
			return;
		}
	}

	return {boxes, solids, surfaces, ramps, items, lamps, rooms};
}

/** Height of what one stands on at x, z, for feet at height y that can step up by `step` */
export function floorAt(plan, x, z, y, step) {
	let floor = CURB;
	for (const s of plan.surfaces) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.y <= y + step) floor = Math.max(floor, s.y);
	for (const r of plan.ramps) {
		if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
		const h = r.y0 + (r.y1 - r.y0) * (z - r.z0) / (r.z1 - r.z0);
		if (h <= y + step) floor = Math.max(floor, h);
	}
	return floor;
}
