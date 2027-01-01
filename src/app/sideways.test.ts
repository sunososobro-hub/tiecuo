import * as fs from 'fs';

const read = (file: string): string => fs.readFileSync(file, 'utf8');

// The part's own source, not its dist/: dist/ lists itself in Partmoor.parts, the online release would then be asked for
// it, and one without it (every release before 0.54.0) is dropped as a whole for the bundled copy
test('sideways is not part of the online release', () => {
	expect(read('partmoor/sideways/sideways.js')).not.toContain('globalThis.Partmoor');
	expect(read('src/app/partmoorLocal.ts')).not.toContain('sideways');
});

test('it goes in before everything, and the styles read what it says', () => {
	expect(read('src/app/partmoorBootstrap.ts').match(/^import .*$/m)[0]).toBe("import './sideways';");

	for (const name of ['vw', 'vh', 'dvh', 'pan-y', 'safe-top', 'safe-right', 'safe-bottom', 'safe-left']) {
		expect(read('src/index.html')).toContain(`--${name}: var(--pm-${name},`);
	}
});
