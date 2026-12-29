export interface Room {
	id: number;
	host: number;
	isHost: boolean;
	online: boolean;
	closed: boolean;
	code: string;
	/** Number of a player, and 1 while there */
	players: [number, 0 | 1][];
	/** The same clock for everybody, ms */
	now(): number;
	send(data: unknown, to?: 'others' | 'all' | 'host' | number): boolean;
	shut(on?: boolean): void;
	leave(): void;
}
export function makeCode(length?: number): string;
export function cleanCode(typed: string): string;
export function createRoom(options: {
	url: string;
	code: string;
	create?: boolean;
	on: {
		ready?(room: Room): void;
		back?(room: Room): void;
		players?(room: Room): void;
		message?(data: unknown, from: number): void;
		waiting?(tries: number): void;
		closed?(why: string): void;
	};
}): Room;
