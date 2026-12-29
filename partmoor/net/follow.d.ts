export interface Going {x: number; z: number; turn: number; vx: number; vz: number}
export function createSender(options?: Record<string, number>): {
	step(now: number, at: {x: number; z: number; turn: number}, far?: boolean): Going | null;
	again(): void;
};
export function createFollower(options?: Record<string, number>): {
	push(now: number, news: Going): void;
	step(now: number, seconds: number): {x: number; z: number; turn: number; speed: number} | null;
	age(now: number): number;
};
