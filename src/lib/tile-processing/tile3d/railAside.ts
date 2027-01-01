import type VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Where the game lays a track of its own over the map's railway (#1163), that stretch of it is not painted on the ground.
// Knows nothing of the game

/** Map units: rail is asked about piece by piece, none longer than this */
const Piece = 8;

/** The lines, with the railway cut where `isReplaced` says so. Every other line is handed back as it is */
export default function leaveOutRail<T extends VectorPolyline>(
	lines: T[], isReplaced: (ax: number, az: number, bx: number, bz: number) => boolean
): T[] {
	return lines.flatMap(line => {
		const {type, pathType} = line.descriptor;

		if (type !== 'path' || pathType !== 'railway') {
			return [line];
		}

		const runs: T['nodes'][] = [];
		let run: T['nodes'] = [];
		let isCut = false;

		for (let i = 0; i + 1 < line.nodes.length; i++) {
			const [a, b] = [line.nodes[i], line.nodes[i + 1]];
			const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Piece));

			for (let k = 0; k < count; k++) {
				const [from, to] = [k, k + 1].map(n => n === 0 ? a : n === count ? b :
					{...a, x: a.x + (b.x - a.x) * n / count, y: a.y + (b.y - a.y) * n / count});

				if (isReplaced(from.x, from.y, to.x, to.y)) {
					isCut = true;

					if (run.length) {
						runs.push(run);
						run = [];
					}
				} else {
					run.push(...(run.length ? [to] : [from, to]));
				}
			}
		}

		if (!isCut) {
			return [line];
		}

		return (run.length ? [...runs, run] : runs).map(nodes => ({...line, nodes}));
	});
}
