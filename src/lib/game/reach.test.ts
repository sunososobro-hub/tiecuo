// `reach.ts` says how far a body that is down reaches (#821): held to the library's people and motions
import * as fs from 'fs';
import {expect, it} from "@jest/globals";
import '../../../partmoor/people.js';
import '../../../partmoor/motion.js';
import '../../../partmoor/actions/stills.js';
import readPerson from "../../app/world/people/readPerson";
import {Heroes, Neighbours} from "../../app/world/people/characters";
import scaredPose from "../../app/world/people/scaredPose";
import {Down, Footprints, Limb} from "./reach";

const files: Record<string, string> = JSON.parse(fs.readFileSync('src/resources/libraryFiles.json', 'utf8'));
const open = (path: string): ArrayBuffer => {
	const {buffer, byteOffset, byteLength} = fs.readFileSync(`src/resources${files[path]}`);

	return buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
};
/** A point of the body this far beyond those looked at is as good as looked at, metres */
const Near = Limb + 0.3;

/** The share of the motion in which one is down: of `Turn` the fall before and the getting up after are not */
it.each<[Down, string, number, number]>([['lying', 'Turn', 0.25, 0.4], ['sitting', 'Scoot', 0, 1]])('%s: the body stays about the points looked at (%s)', (down, name, from, to) => {
	const motions = scaredPose(Partmoor.readMotions(open('styles/modern/realistic/characters/people_clips.glb'))) as any;
	const clip = motions[name];
	const points = [[0, 0], ...Footprints[down]];
	let far = 0;

	for (const {path} of [...Heroes, ...Neighbours]) {
		const {bones, levels} = readPerson(open(path));

		for (let k = 0; k <= 8; k++) {
			const f = Math.round((from + (to - from) * k / 8) * clip.frames);
			const tracks: Map<string, number[]> = new Map(Object.entries<Float32Array>(clip.turn)
				.map(([bone, track]) => [`${bone}.rotation`, Array.from(track.subarray(f * 4, f * 4 + 4))]));
			tracks.set('Root.translation', Array.from<number>(clip.move.subarray(f * 3, f * 3 + 3)));
			const {position} = Partmoor.bakePose({bones, mesh: levels[2]} as any, tracks);

			for (let i = 0; i < position.length; i += 3) {
				far = Math.max(far, Math.min(...points.map(([ahead, side]) => Math.hypot(position[i + 2] - ahead, position[i] - side))));
			}
		}
	}

	expect(far).toBeLessThan(Near);
});
