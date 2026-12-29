import PowerlineGraph from "~/lib/tile-processing/powerline-graph/PowerlineGraph";
import {NodeType} from "~/lib/tile-processing/powerline-graph/PowerlineNode";
import Vec2 from "~/lib/math/Vec2";

describe('PowerlineGraph', () => {
	it('should connect wires to poles despite rounding errors and skip ends without a pole', () => {
		const graph = new PowerlineGraph();

		for (const x of [0.3, 35, 70]) {
			graph.addPowerlineNode(NodeType.Pole, new Vec2(x, 10));
		}

		graph.addPowerlinePolyline([0.1 + 0.2, 35, 70, 105].map(x => new Vec2(x, 10)));
		graph.processGraph();
		graph.createEntities();

		expect(graph.entities.segments.length).toBe(2);

		for (const {start, end} of graph.entities.segments) {
			expect(start.type).toBe(NodeType.Pole);
			expect(end.type).toBe(NodeType.Pole);
		}

		// Crossarms are along X in the model, the wire is along X too, so all poles turn by a quarter
		for (const node of graph.entities.nodes) {
			expect(Math.abs(Math.cos(node.rotation))).toBeLessThan(0.001);
		}
	});
});
