import * as fs from "fs";
import * as path from "path";
import getHeldPose, {HeldFiles, HeldPose, getHandFile, getMounts, setMounts} from "./heldWeapon";
import parseGLB from "~/app/objects/models/parseGLB";
import {ArmKinds} from "~/lib/game/arms";
import {isGun} from "~/lib/game/fight";

const bundled = (file: string): ArrayBuffer => {
	const data = fs.readFileSync(path.join(__dirname, '../../../resources/library', path.basename(file)));

	return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
};

describe('the mounts that travel inside each weapon (#525)', () => {
	it('has a grip for every one, and a muzzle for every gun', () => {
		for (const kind of ArmKinds) {
			const {sockets} = parseGLB(bundled(HeldFiles[kind].file));

			expect(sockets.grip).toHaveLength(1);
			expect(Boolean(sockets.muzzle)).toBe(isGun(kind));
		}
	});

	it('puts what the model says into the pose', () => {
		setMounts('smg', parseGLB(bundled(HeldFiles.smg.file)).sockets);

		expect(getMounts('smg').sights).toEqual({rear: [0.1285, 0.03], front: [0.1405, 0.3]});
		expect(getMounts('smg').magazine.min).toEqual([-0.0135, -0.14, 0.06]);
		expect(getHeldPose('smg', Infinity, [0, 0, 0], 1).port).toBeDefined();
	});

	it('takes the belt box off the MG3 and puts the hand back under the front (#842)', () => {
		setMounts('mg3', parseGLB(bundled(HeldFiles.mg3.file)).sockets);
		const during = (reload: number | null): HeldPose => getHeldPose('mg3', Infinity, [0, 0, 0], 1, 0, reload);

		expect(during(null).left.shape).toBe('support');
		expect(during(0.3).left.shape).toBe('grip');
		expect(during(0.41).magazine).toBeNull();
		expect(during(0.65).magazine).toBeTruthy();
	});
});

it('has a mount for the light inside the street lamp (#525)', () => {
	const data = fs.readFileSync(path.join(__dirname, '../../../resources/models/street_lamp.glb'));

	expect(parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)).sockets.head).toEqual([[0, 7.85, 1.95]]);
});

test('the dead have the open hand of their own and close none', () => {
	expect(getHandFile('open', true)).toContain('hands_zombie');
	expect(getHandFile('grip', true)).toBeNull();
	expect(getHandFile('open', false)).toContain('hands_glove_work');
});
