/** See swim.js: the body of one who snorkels, only numbers */
export interface SwimState {
	eye: number;
	afloat: boolean;
	under: boolean;
	diving: boolean;
	breath: number;
	tired: boolean;
}

export function createSwim(options?: Record<string, number>): {
	step(input: {depth?: number; pitch?: number; dive?: boolean}, seconds?: number): SwimState;
	reset(): void;
};
