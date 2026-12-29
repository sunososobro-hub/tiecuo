import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";

/** The bite button at a window (#770): breaks it, then over the sill. Which window is in reach `ZombieMoves` knows */
export default class WindowBreak implements InfectionPart {
	public constructor(private readonly kit: InfectionKit) {
	}

	public press({game, world: {scale}}: InfectionStep): boolean {
		const {moves, flush} = this.kit;

		if (!moves.opening) {
			return false;
		}

		const hole = moves.goThrough(game, moves.opening, scale);

		if (hole) {
			flush(hole, scale);
		}

		return true;
	}

	public label(): string | null {
		const {moves} = this.kit;

		return moves.opening && moves.getLabel(moves.opening);
	}
}
