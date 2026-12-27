// Who made the game, one line on the home page (#606). "credit" in meshmoor's games/tiecuo/config.json changes it without a deploy
export interface Credit {
	name: string;
	url: string;
}

const Usual: Credit = {name: '@alonsohsu', url: 'https://www.threads.com/@alonsohsu'};

let credit: Credit = Usual;
const listeners: Set<(credit: Credit) => void> = new Set();

/** What is missing or not usable stays the usual one. Only https: the address becomes a link */
export function applyCredit(raw?: unknown): void {
	const {name, url} = (raw ?? {}) as Partial<Record<keyof Credit, unknown>>;

	credit = {
		name: typeof name === 'string' && name.trim() ? name.trim() : Usual.name,
		url: typeof url === 'string' && /^https:\/\/[^\s/]/.test(url) ? url : Usual.url
	};

	for (const listener of listeners) {
		listener(credit);
	}
}

/** Told at once and again when config.json has come, which may be after the home page is drawn */
export function listenCredit(listener: (credit: Credit) => void): () => void {
	listeners.add(listener);
	listener(credit);

	return () => {
		listeners.delete(listener);
	};
}

export const getCredit = (): Credit => credit;
