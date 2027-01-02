export interface PhoneTurn {
	readonly on: boolean;
	ask(): Promise<boolean>;
	start(): void;
	stop(): void;
	step(seconds: number): {yaw: number; pitch: number};
}
export function createPhoneTurn(options?: Record<string, number>): PhoneTurn;
