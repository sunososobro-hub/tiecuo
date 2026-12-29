export function createOnline(options?: Record<string, unknown>): {
	ask(send: () => Promise<Response>): Promise<Response | null>;
	readonly isOnline: boolean;
	readonly until: number;
	readonly why: string;
};
