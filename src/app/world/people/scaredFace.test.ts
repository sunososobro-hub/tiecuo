import '../../../../partmoor/wear.js';
import * as fs from 'fs';
import readPerson, {paint, Person} from "./readPerson";
import {Neighbours} from "./characters";
import fitScaredFace, {fitFaceAway, scaredFaceOf, trimToFace} from "./scaredFace";

const files: Record<string, string> = JSON.parse(fs.readFileSync('src/resources/libraryFiles.json', 'utf8'));
const open = (name: string): Person => {
	const {buffer, byteOffset, byteLength} = fs.readFileSync(`src/resources${files[Neighbours.find(({path}) => path.endsWith(`/${name}_v3.glb`)).path]}`);

	return readPerson(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
};

// the worker has rays that go backwards, grandma the most hair
test.each(['worker', 'grandma'])('the face of %s is the same as with every triangle of the body, and is worked out once', name => {
	const {levels: [mesh], bones, parts} = open(name);
	const [chest, head] = ['Chest', 'Head'].map(bone => (bones.find(one => one.name === bone) as unknown as {at: number[]}).at);
	const whole = Partmoor.wearOn({mesh, bones}, {
		from: 'Chest', to: 'Head', at: 1 + 0.09 / (head[1] - chest[1]),
		long: 0.15, around: 0.17, facing: [0, 0, 1], lift: 0.004, picture: [0, 1, 1, 0]
	});
	const face = fitScaredFace({mesh, bones});

	expect(face).toEqual(whole);
	expect(trimToFace(mesh, chest, head).length).toBeLessThan(mesh.indices.length / 3);
	// the same body in other clothes
	expect(fitScaredFace({mesh: paint(mesh, parts[0], {tee: [0.5, 1, 1]}), bones})).toBe(face);
});

// #1052: what came from elsewhere is used, nothing is laid on the skin in a frame
test('a face fitted away from the frames is not fitted again', async () => {
	const {levels: [mesh], bones} = open('grandma');
	const sheet = {...mesh};
	const fit = jest.fn(async () => sheet);
	const wear = jest.spyOn(Partmoor, 'wearOn');

	await fitFaceAway({mesh, bones}, fit);
	await fitFaceAway({mesh, bones}, fit);

	expect(scaredFaceOf({mesh, bones})).toBe(sheet);
	expect(fit).toHaveBeenCalledTimes(1);
	expect(wear).not.toHaveBeenCalled();
	wear.mockRestore();
});
