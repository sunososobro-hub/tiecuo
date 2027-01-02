// The ground a model stands on, as polygons (#1459): where a triangle of it is overhead, and what cannot be reached on foot from
// outside because of that. Read by tools/landmark-outlines.mjs, which runs it in the page too: no imports
// `corners`: x, y, z of every corner, three to a triangle, in meters with the ground at 0
function getOutline(corners) {
	/** Meters: a cell, how much lower than this is ground, what a polygon may leave out, and holes one does not stand in */
	const Cell = 0.5, Ground = 0.3, Slack = 0.6, Least = 1;
	/** Cells kept free all around, for a body */
	const Room = 2;
	const Pad = 4;
	let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];

	for (let i = 0; i < corners.length; i += 3) {
		minX = Math.min(minX, corners[i]);
		maxX = Math.max(maxX, corners[i]);
		minZ = Math.min(minZ, corners[i + 2]);
		maxZ = Math.max(maxZ, corners[i + 2]);
	}

	const [fromX, fromZ] = [Math.floor(minX / Cell) - Pad, Math.floor(minZ / Cell) - Pad];
	const wide = Math.ceil(maxX / Cell) + Pad - fromX, long = Math.ceil(maxZ / Cell) + Pad - fromZ;
	const covered = new Uint8Array(wide * long);

	for (let i = 0; i < corners.length; i += 9) {
		if (Math.max(corners[i + 1], corners[i + 4], corners[i + 7]) < Ground) {
			continue;
		}

		const t = [0, 3, 6].map(k => [corners[i + k] / Cell - fromX, corners[i + k + 2] / Cell - fromZ]);
		const [x0, x1] = [Math.min(...t.map(c => c[0])), Math.max(...t.map(c => c[0]))].map(Math.floor);
		const [z0, z1] = [Math.min(...t.map(c => c[1])), Math.max(...t.map(c => c[1]))].map(Math.floor);

		for (let x = x0; x <= x1; x++) {
			for (let z = z0; z <= z1; z++) {
				// apart along the normal of an edge: the triangle does not touch the cell
				const isApart = t.some(([ax, az], k) => {
					const [bx, bz] = t[(k + 1) % 3];
					const [nx, nz] = [az - bz, bx - ax];
					const own = t.map(([px, pz]) => px * nx + pz * nz);
					const middle = (x + 0.5) * nx + (z + 0.5) * nz;
					const reach = (Math.abs(nx) + Math.abs(nz)) / 2;

					return Math.min(...own) > middle + reach || Math.max(...own) < middle - reach;
				});

				if (!isApart) {
					covered[x * long + z] = 1;
				}
			}
		}
	}

	// a body needs room. What the outside does not flow into from the corner is inside
	const isNear = (x, z) => {
		for (let i = Math.max(0, x - Room); i <= Math.min(wide - 1, x + Room); i++) {
			for (let j = Math.max(0, z - Room); j <= Math.min(long - 1, z + Room); j++) {
				if (covered[i * long + j]) {
					return true;
				}
			}
		}

		return false;
	};
	const outside = new Uint8Array(wide * long);
	const todo = [0];

	outside[0] = 1;

	while (todo.length) {
		const at = todo.pop();
		const [x, z] = [Math.floor(at / long), at % long];

		for (const [i, j] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
			if (i >= 0 && j >= 0 && i < wide && j < long && !outside[i * long + j] && !isNear(i, j)) {
				outside[i * long + j] = 1;
				todo.push(i * long + j);
			}
		}
	}

	// around the inside, with it on the left
	const isIn = (x, z) => x >= 0 && z >= 0 && x < wide && z < long && !outside[x * long + z];
	const edges = new Map();
	const add = (ax, az, bx, bz) => {
		const key = `${ax} ${az}`;

		edges.set(key, [...edges.get(key) ?? [], [bx, bz]]);
	};

	for (let x = 0; x < wide; x++) {
		for (let z = 0; z < long; z++) {
			if (isIn(x, z)) {
				if (!isIn(x, z - 1)) add(x, z, x + 1, z);
				if (!isIn(x + 1, z)) add(x + 1, z, x + 1, z + 1);
				if (!isIn(x, z + 1)) add(x + 1, z + 1, x, z + 1);
				if (!isIn(x - 1, z)) add(x, z + 1, x, z);
			}
		}
	}

	const rings = [];

	while (edges.size) {
		const [start] = edges.keys();
		const ring = [];
		let key = start;

		do {
			const next = edges.get(key);
			const [x, z] = next.pop();

			if (!next.length) {
				edges.delete(key);
			}

			ring.push([x, z]);
			key = `${x} ${z}`;
		} while (key !== start);

		rings.push(ring);
	}

	// Douglas-Peucker, from the two corners farthest apart
	const simplify = points => {
		const [a, b] = [points[0], points[points.length - 1]];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		let [most, at] = [0, 0];

		points.forEach(([x, z], i) => {
			const away = Math.abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / length;

			if (away > most) {
				[most, at] = [away, i];
			}
		});

		return most * Cell > Slack ? [...simplify(points.slice(0, at + 1)).slice(0, -1), ...simplify(points.slice(at))] : [a, b];
	};
	const getArea = ring => ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - z * ring[(i + 1) % ring.length][0], 0) / 2;

	return rings.filter(ring => Math.abs(getArea(ring)) * Cell ** 2 > Least).map(ring => {
		const from = ring.reduce((best, [x, z], i) => x + z < ring[best][0] + ring[best][1] ? i : best, 0);
		const turned = [...ring.slice(from), ...ring.slice(0, from)];
		const far = turned.reduce((best, [x, z], i) => (
			Math.hypot(x - turned[0][0], z - turned[0][1]) > Math.hypot(turned[best][0] - turned[0][0], turned[best][1] - turned[0][1]) ? i : best
		), 0);

		return [...simplify(turned.slice(0, far + 1)).slice(0, -1), ...simplify([...turned.slice(far), turned[0]]).slice(0, -1)]
			.map(([x, z]) => [(x + fromX) * Cell, (z + fromZ) * Cell]);
	});
}

if (typeof module === 'object') {
	module.exports = {getOutline};
}
