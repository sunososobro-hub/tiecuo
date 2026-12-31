// The way into the survival story (#1148): `?story=survival`. Without it nothing of the story runs.
import type {Storage} from "../slots";

const Name = 'story';

export const wantsStory = (search: string): boolean => new URLSearchParams(search).get(Name) === 'survival';

/** The address of the other games. One that does not ask for the story is left letter for letter */
export function offStorySearch(search: string): string {
	if (!wantsStory(search)) {
		return search;
	}

	const query = new URLSearchParams(search);
	query.delete(Name);

	return String(query) && `?${query}`;
}

const Prefix = 'story.';

/** All the story keeps has this in front of its name: it never meets the other games, whatever they keep */
export const createStoryStorage = (storage: Storage): Storage => ({
	getItem: key => storage.getItem(Prefix + key),
	setItem: (key, value) => storage.setItem(Prefix + key, value),
	removeItem: key => storage.removeItem(Prefix + key)
});

/** `?story=survival&debug&day=1.5`: the day to go to at once, from 0; null when none is asked for */
export function readStoryDay(search: string): number | null {
	const asked = new URLSearchParams(search).get('day');
	const day = Number(asked);

	return asked && day >= 0 && day <= 6 ? day : null;
}
