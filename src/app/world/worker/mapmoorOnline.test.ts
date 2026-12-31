/**
 * @jest-environment node
 */
// The mapmoor the players get (its versions.json) must have everything the game calls, or everyone stays on the bundled
// copy and releases do nothing (as #1022 for partmoor). And the copy must be the very release the game was tried with
import {execFileSync} from 'child_process';
import {createHash} from 'crypto';
import * as fs from 'fs';
import {pickRelease, ReleaseRef} from '../../../../mapmoor/loader.js';
import {MapmoorNeeds} from '~/lib/mapmoor';
import {MapmoorPin} from './mapmoorLoad';

const Raw = 'https://raw.githubusercontent.com/sunososobro-hub/mapmoor/';
const load = (text: string): Record<string, unknown> => new Function(`${text}\nreturn Mapmoor;`)();

// curl, not fetch: it follows the proxy settings of the places this runs in. null: could not ask
function read(url: string): {status: number; body: string} | null {
	try {
		const out = execFileSync('curl', ['-sS', '--max-time', '15', '--retry', '2', '-w', '\n%{http_code}', url],
			{encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore']});
		const cut = out.lastIndexOf('\n');
		const status = Number(out.slice(cut + 1));

		return status === 200 || status === 404 ? {status, body: out.slice(0, cut)} : null;
	} catch {
		return null;
	}
}

test('the bundled copy is the pinned release, untouched', () => {
	const manifest = JSON.parse(fs.readFileSync('mapmoor/manifest.json', 'utf8'));

	expect(manifest.build).toBe(MapmoorPin.build);
	expect(load(fs.readFileSync('mapmoor/mapmoor.js', 'utf8')).build).toBe(MapmoorPin.build);
	expect(fs.readFileSync('mapmoor/VERSION', 'utf8').split('\n')[0]).toBe(MapmoorPin.commit);

	for (const [name, {sha256}] of Object.entries(manifest.files as Record<string, {sha256: string}>)) {
		expect([name, createHash('sha256').update(fs.readFileSync(`mapmoor/${name}`)).digest('hex')]).toEqual([name, sha256]);
	}
});

test('the released mapmoor and the pin have every function the game calls', () => {
	const versions = read(`${Raw}main/versions.json`);
	const released = versions && pickRelease(JSON.parse(versions.body), 'tiecuo');

	for (const {commit, build} of [MapmoorPin, released].filter(Boolean) as ReleaseRef[]) {
		const code = read(`${Raw}${commit}/dist/mapmoor.js`);

		// no network: nothing to judge. A file that is not there is a real failure
		if (!code) {
			return console.warn('mapmoor not reachable, release not checked');
		}

		expect({commit, status: code.status}).toEqual({commit, status: 200});

		const api = load(code.body);

		expect({commit, build: api.build, missing: MapmoorNeeds.filter(name => typeof api[name] !== 'function')})
			.toEqual({commit, build, missing: []});
	}
}, 120000);
