// What a pull request changes, for CI: the paths, a renamed file under both names. null when git cannot tell: then everything runs.
import {execFileSync} from 'node:child_process';

const git = (...asked) => execFileSync('git', asked, {encoding: 'utf8', maxBuffer: 1e8}).trim();

/** The run is on the merge commit GitHub makes, whose first parent is the base. The checkout has that one commit alone */
export function readPullRequest() {
	try {
		if (git('rev-parse', '--is-shallow-repository') === 'true') git('fetch', '-q', '--no-tags', '--depth=2', 'origin', git('rev-parse', 'HEAD'));
		git('rev-parse', '--verify', '-q', 'HEAD^2');
		return git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0').filter(Boolean);
	} catch (e) {
		console.log(`What changed cannot be read: ${e.message}`);
		return null;
	}
}
