export function createStats(options: {game: string; url?: string; dev?: boolean}): {
	id: string | null;
	event(name: string, label?: string, value?: number): void;
	playing(on: boolean): void;
	flush(): void;
};
