// Which tests a pull request to dev has to run (#1104, docs/dev-line.md). Pure: what changed in, what to run out. Everything runs again on dev
// before main moves, so what is missed here is found there.
/** Read by nobody but people. The two that a test reads are not among them */
const isText = file => /\.md$|^(docs|shots|\.agent)\//.test(file) && !['docs/tuning.md', 'docs/multiplayer.md'].includes(file);
/** Jest follows imports, so it knows which tests such a file reaches */
const isCode = file => /^src\/.*\.tsx?$/.test(file) && !/\.d\.ts$/.test(file);
/** These read the code as text, which no import shows: they run with any change of the code */
const ReadsCode = [
	'src/app/buttonStats.test.ts', 'src/app/partmoorOnline.test.ts', 'src/app/partmoorRelease.test.ts', 'src/app/title.test.ts', 'src/app/world/library.test.ts',
	'src/lib/tile-processing/vector/providers/harbourTags.test.ts', 'src/lib/tile-processing/vector/providers/seaBarriers.test.ts'
];

/**
 * @param changes `[status, file]` as `git diff --name-status --no-renames` tells them, null when that could not be read
 * @returns 'all', or the files whose tests are to run (none: nothing but text changed)
 */
function planTests(changes) {
	if (!changes?.length) return 'all';
	const rest = changes.filter(([, file]) => !isText(file));
	// JSON, tools, partmoor, settings, a file that is gone, anything unknown
	if (rest.some(([status, file]) => !isCode(file) || !['A', 'M'].includes(status))) return 'all';
	return rest.length ? [...new Set([...rest.map(([, file]) => file), ...ReadsCode])] : [];
}

module.exports = {planTests, ReadsCode};
