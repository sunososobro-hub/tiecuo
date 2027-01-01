// What a run of CI is about (#1104): `[status, file]` rows, a renamed file as one gone and one new. null when git cannot tell: then everything runs.
import {execFileSync} from 'node:child_process';

const git = (...asked) => execFileSync('git', asked, {encoding: 'utf8', maxBuffer: 1e8}).trim();
const diff = (from, to) => git('diff', '--name-status', '--no-renames', '-z', from, to).split('\0').filter(Boolean)
	.reduce((rows, part, i) => (i % 2 ? rows.at(-1).push(part) : rows.push([part]), rows), []);
// The checkout has one commit alone
const isShallow = () => git('rev-parse', '--is-shallow-repository') === 'true';
const tryTo = read => {
	try {
		return read();
	} catch (e) {
		console.log(`What changed cannot be read: ${e.message}`);
		return null;
	}
};

/** Of a pull request: its run is on the merge commit GitHub makes, whose first parent is the base */
export const readPullRequest = () => tryTo(() => {
	if (isShallow()) git('fetch', '-q', '--no-tags', '--depth=2', 'origin', git('rev-parse', 'HEAD'));
	git('rev-parse', '--verify', '-q', 'HEAD^2');
	return diff('HEAD^1', 'HEAD');
});

/** Of a push to dev: all that would go live with it, not the last commit alone. An earlier one may have been red, or never checked */
export const readSinceLive = () => tryTo(() => {
	git('fetch', '-q', '--no-tags', ...(isShallow() ? ['--depth=1'] : []), 'origin', 'refs/heads/main');
	return diff('FETCH_HEAD', 'HEAD');
});

/** What reading more of the same change needs: the base of the run. Call one of the two above first */
export const baseOf = isPull => (isPull ? 'HEAD^1' : 'FETCH_HEAD');
export const readFileAt = (commit, file) => git('show', `${commit}:${file}`);
export const readChangedLines = (base, file) => git('diff', '-U0', base, 'HEAD', '--', file).split('\n')
	.filter(line => /^[+-](?![+-])/.test(line)).map(line => line.slice(1).trim()).filter(Boolean);
