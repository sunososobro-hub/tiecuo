import {createDead, Dead} from "./dead";
import {createDeadVoices, HearRange, MaxVoices, VoiceCall} from "./deadVoices";
import {gunSounds, soundBanks, soundFiles} from "../../street/sounds";

const me = {x: 0, z: 0};
const at = (x: number): Dead => createDead(x, 0, 0);

function run(voices: ReturnType<typeof createDeadVoices>, herd: Dead[], seconds: number, more: {isDown?: boolean} = {}): VoiceCall[] {
	const calls: VoiceCall[] = [];

	for (let t = 0; t < seconds; t += .1) {
		calls.push(...voices.update({herd, me, scale: 1, seconds: .1, ...more}));
		expect(voices.count).toBeLessThanOrEqual(MaxVoices + 1);
	}

	return calls;
}

it('never lets a whole herd sound at once', () => {
	const herd = Array.from({length: 20}, (_, i) => at(5 + i * .5));
	const voices = createDeadVoices();
	run(voices, herd, .2);
	herd.forEach(dead => dead.goal = {x: 0, z: 0, left: 5});
	const calls = run(voices, herd, 60);

	expect(calls.length).toBeGreaterThan(5);
	expect(calls.length).toBeLessThan(80);
	expect(calls.some(call => call.name === 'horde')).toBe(true);
});

it('hears nothing from beyond its range', () => {
	expect(run(createDeadVoices(), [at(HearRange + 1)], 60)).toEqual([]);
});

it('cries out when one notices somebody, and only once for the chase', () => {
	const dead = at(20);
	const voices = createDeadVoices(() => .9);
	run(voices, [dead], .2);
	dead.goal = {x: 0, z: 0, left: 5};

	expect(run(voices, [dead], 1).map(call => call.name)).toEqual(['growl_raspy']);
});

it('has a bite, then chewing, where the biter stands', () => {
	const dead = at(1);
	const voices = createDeadVoices(() => 0);
	run(voices, [dead], .2);
	dead.wait = 3;
	const calls = run(voices, [dead], 1.5);

	expect(calls.filter(call => call.isBite).map(call => [call.name, call.x])).toEqual([['zombie_snarl', 1]]);
	expect(calls.map(call => call.name)).toContain('chew');
});

it('does not take a blow for a bite', () => {
	const dead = at(1);
	const voices = createDeadVoices(() => 0);
	run(voices, [dead], .2);
	dead.wait = 1.6;

	expect(run(voices, [dead], .5).some(call => call.isBite)).toBe(false);
});

it('gives a fall its three sounds', () => {
	const voices = createDeadVoices();
	voices.felled({x: 3, z: 0});

	expect(run(voices, [], 1).map(call => call.name)).toEqual(['zombie_fall', 'death_rattle', 'body_drop_concrete']);
});

it('puts the takes of one sound under one name', () => {
	const banks = soundBanks(soundFiles()) as Record<string, {files: string[]}>;

	expect(banks.step_road.files).toHaveLength(4);
	expect(banks.groan.files).toHaveLength(3);
	expect(banks.step_road_1).toBeUndefined();
});

it('uses the indoor rifle under a roof, and drops a case after a shot', () => {
	expect(gunSounds('rifle', true).indoor).toBe('rifle_indoor');
	expect(gunSounds('rifle', false).indoor).toBeNull();
	expect(gunSounds('shot', true).casing).toBeGreaterThan(0);
	expect(gunSounds('swing', true)).toBeNull();
});
