import type GroundHeights from "~/app/three/GroundHeights";
import type {EdgePoint, MotorwayEdges} from "../../../mapmoor/motorways";

// Nothing grows on the shoulders of the freeways nor through their barriers (#1440)

/** Side of a cell, map units, and how far beside a barrier it is kept free, meters */
const Cell = 1.5;
const Beside = 0.7;
/** Seconds without a change before the plants are told: while tiles come in there is one after the other */
const Calm = 4;
/** Numbers of cells across: more than there are in the map */
const Across = 2 ** 26;

const keyOf = (x: number, z: number): number => Math.floor(x / Cell) * Across + Math.floor(z / Cell);

export default class HighwayClearing {
	private cells: Set<number> = new Set();
	private next: Set<number> = null;
	private wait: number = 0;

	public constructor(private readonly heights: GroundHeights) {
		heights.addClearing((x, z) => this.cells.has(keyOf(x, z)));
	}

	public *fill({shoulders, barriers}: MotorwayEdges, scale: number): Generator<void> {
		const cells = new Set<number>();
		const add = ([ax, , az]: EdgePoint, [bx, , bz]: EdgePoint): void => {
			const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / Cell * 1.5) || 1;

			for (let i = 0; i <= steps; i++) {
				cells.add(keyOf(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps));
			}
		};

		for (const {road, edge, isBridge} of shoulders) {
			if (isBridge) {
				continue;
			}

			for (let i = 1; i < road.length; i++) {
				const rows = Math.ceil(Math.hypot(edge[i][0] - road[i][0], edge[i][2] - road[i][2]) / Cell * 1.5) || 1;

				for (let k = 0; k <= rows; k++) {
					const [a, b] = [i - 1, i].map(n => road[n].map((v, j) => v + (edge[n][j] - v) * k / rows) as EdgePoint);

					add(a, b);
				}
			}

			yield;
		}

		for (const {points, kind} of barriers) {
			if (kind === 'bridge') {
				continue;
			}

			for (let i = 1; i < points.length; i++) {
				const [a, b] = [points[i - 1], points[i]];
				const long = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
				const [ox, oz] = [-(b[2] - a[2]) / long * Beside * scale, (b[0] - a[0]) / long * Beside * scale];

				for (const side of [-1, 0, 1]) {
					add([a[0] + ox * side, 0, a[2] + oz * side], [b[0] + ox * side, 0, b[2] + oz * side]);
				}
			}

			yield;
		}

		this.next = cells;
		this.wait = Calm;
	}

	public update(deltaTime: number): void {
		if (!this.next || (this.wait -= deltaTime) > 0) {
			return;
		}

		const {cells, next} = this;
		const isSame = cells.size === next.size && [...next].every(cell => cells.has(cell));

		this.cells = next;
		this.next = null;

		if (!isSame) {
			this.heights.cutVersion++;
		}
	}
}
