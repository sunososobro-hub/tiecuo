// Which of the parts the game loads differ between the partmoor release pinned before a change and after it (#1228, docs/dev-line.md).
// Read from partmoor's public repo; anything that cannot be read is null, and then every check runs.
import {readFileAt} from './read-changes.mjs';

const Raw = 'https://raw.githubusercontent.com/sunososobro-hub/partmoor/';
const pinOf = commit => /^export const Pin = '([0-9a-f]{40})';$/m.exec(readFileAt(commit, 'src/app/partmoorRelease.ts'))?.[1];
const partsOf = commit => [...readFileAt(commit, 'src/app/partmoorLocal.ts').matchAll(/^import '[^']*\/(\w+)\.js';$/gm)].map(([, part]) => part);
/** The version a built part names itself is not a change of it */
export const withoutVersion = code => code.replace(/^\/\* partmoor [\d.]+ /, '/* partmoor ').replace(/^(P\.parts(\.\w+|\['\w+'\]) = )'[\d.]+';$/m, '$1');

export async function readDifferingParts(base, files) {
	if (!files.includes('src/app/partmoorRelease.ts')) return [];
	const [was, is] = [pinOf(base), pinOf('HEAD')];
	if (!was || !is) return null;
	const read = async (pin, part) => {
		const response = await fetch(`${Raw}${pin}/dist/${part}.js`, {signal: AbortSignal.timeout(30000)});
		// a part that the older release did not have yet
		if (response.status === 404) return null;
		if (!response.ok) throw new Error(`${part}: HTTP ${response.status}`);
		return withoutVersion(await response.text());
	};
	const parts = [...new Set([...partsOf(base), ...partsOf('HEAD')])];
	const same = await Promise.all(parts.map(async part => {
		const [before, after] = await Promise.all([read(was, part), read(is, part)]);
		return before !== null && before === after;
	}));
	const differs = parts.filter((part, i) => !same[i]);
	console.log(`partmoor ${was.slice(0, 7)} -> ${is.slice(0, 7)}, parts that differ: ${differs.join(' ') || 'none'}`);
	return differs;
}
