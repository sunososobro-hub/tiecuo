/**
 * A cheap copy of a model for far away: points that share a cell of a grid become one, and what is left without a surface goes.
 * 自己寫 simplify：meshmoor 的機車和人沒有遠處版（人最少也要 1400 個三角形）
 */
export interface PlainMesh {
	position: Float32Array;
	normal: Float32Array;
	/** One color per point */
	color: Float32Array;
	indices: Uint32Array;
}

/** Colors closer than this are one, so that a corner between two paints stays sharp and all else is shared */
const ColorStep = 0.12;

export default function simplify({position, normal, color, indices}: PlainMesh, cell: number): PlainMesh {
	const cells = new Map<string, {index: number; sum: number[]; count: number}>();
	const cellOf = Array.from({length: position.length / 3}, (_, v) => {
		const point = position.subarray(v * 3, v * 3 + 3);
		// shifted by half a cell: the middle of a model, x = 0, is the middle of a cell
		const key = Array.from(point, x => Math.round(x / cell)).join();
		const found = cells.get(key) ?? {index: cells.size, sum: [0, 0, 0], count: 0};
		cells.set(key, found);
		point.forEach((x, k) => found.sum[k] += x);
		found.count++;

		return found;
	});

	const points = new Map<string, {index: number; at: number[]; normal: number[]; color: number[]}>();
	const triangles = new Set<string>();
	const out: number[] = [];

	for (let i = 0; i < indices.length; i += 3) {
		const corners = Array.from(indices.subarray(i, i + 3));
		const at = corners.map(v => cellOf[v]);

		if (at[0] === at[1] || at[1] === at[2] || at[2] === at[0]) {
			continue;
		}

		const paint = [0, 1, 2].map(k => corners.reduce((sum, v) => sum + color[v * 3 + k], 0) / 3);
		const tone = paint.map(x => Math.round(x / ColorStep)).join();
		const name = at.map(c => c.index).sort((a, b) => a - b).join();

		// also the back of a thin sheet: both sides are drawn
		if (triangles.has(name)) {
			continue;
		}

		triangles.add(name);

		corners.forEach((v, j) => {
			const key = `${at[j].index} ${tone}`;
			const point = points.get(key) ?? {
				index: points.size, at: at[j].sum.map(x => x / at[j].count), normal: [0, 0, 0], color: paint
			};
			points.set(key, point);
			point.normal = point.normal.map((x, k) => x + normal[v * 3 + k]);
			out.push(point.index);
		});
	}

	const list = Array.from(points.values());

	return {
		position: new Float32Array(list.flatMap(p => p.at)),
		normal: new Float32Array(list.flatMap(p => p.normal.map(x => x / (Math.hypot(...p.normal) || 1)))),
		color: new Float32Array(list.flatMap(p => p.color)),
		indices: new Uint32Array(out)
	};
}
