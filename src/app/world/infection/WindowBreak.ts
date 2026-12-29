import type {InfectionKit, InfectionPart, InfectionStep} from "./parts";

/** The bite button at a window (#770): breaks it, then over the sill. Which window is in reach `ZombieMoves` knows */
export default class WindowBreak implements InfectionPart {
	public constructor(private readonly kit: InfectionKit) {
	}

	public press(step: InfectionStep): boolean {
		const window = this.kit.body.window();
		window?.go(step);

		return window !== null;
	}

	public label(): string | null {
		return this.kit.body.window()?.label ?? null;
	}
}
