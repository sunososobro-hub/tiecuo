// Which page a fresh load of the home page shows, with 「猜地點」 (#1100) there

/** 'choose': 殭屍 or 猜地點 is asked first. 'guess': its own start page. 'zombie': the home page there always was */
export type GuessEntry = 'choose' | 'guess' | 'zombie';

/** These name where they go already */
const Direct = ['zombie', 'room', 'duel', 'survival'];

/** `?guess` leads there whether the entry is on or not, so that it can be tried before it is shown */
export function guessEntry(search: string, isOn: boolean): GuessEntry {
	const query = new URLSearchParams(search);

	return query.has('guess') ? 'guess' : !isOn || Direct.some(name => query.has(name)) ? 'zombie' : 'choose';
}
