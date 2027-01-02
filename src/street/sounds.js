// What the street sounds like: the player's steps and the air around them, through partmoor's `sound`.
// The files come from meshmoor's base/sfx (made from the numbers here by tools/export_sounds.mjs: change one, make them again).
// In /street/ a file that has not arrived, or cannot, is made on the spot instead. The map gives `load`, which has a copy of each file for that.
const LIBRARY = 'https://models.jovenven.com/', SFX_COMMIT = '8d6f139a02ad58fd53065538b046f568ee8cd4f3';
const STRIDE = .75;      // metres per step when walking
const GROUND = {          // each kind of floor: how a step on it sounds
	road: {from: 2400, to: 320, seconds: .09, volume: .34},
	tile: {from: 4200, to: 700, seconds: .06, volume: .3},
	soil: {from: 1100, to: 160, seconds: .13, volume: .3}
};

/** What a fight sounds like, when made on the spot: [noise or tone, its numbers] */
export const FIGHT = {
	swing: [['noise', {type: 'bandpass', from: 500, to: 1700, q: 1.2, attack: .05, seconds: .14, volume: .22}]],
	thud: [['tone', {from: 150, to: 45, seconds: .16, volume: .6, after: .08}], ['noise', {from: 1400, to: 150, seconds: .1, volume: .4, after: .08}]],
	slash: [['noise', {type: 'bandpass', from: 5200, to: 1400, q: 1.5, seconds: .12, volume: .4, after: .08}], ['tone', {from: 120, to: 55, seconds: .09, volume: .3, after: .08}]],
	fall: [['tone', {from: 90, to: 35, seconds: .28, volume: .6, after: .5}], ['noise', {from: 700, to: 90, seconds: .3, volume: .35, after: .5}]],
	shot: [['noise', {from: 7000, to: 250, seconds: .35, volume: 1}], ['tone', {type: 'square', from: 180, to: 40, seconds: .12, volume: .5}], ['noise', {from: 900, to: 120, attack: .03, seconds: .9, volume: .18, after: .12}]],
	rifle: [['noise', {from: 9000, to: 200, seconds: .45, volume: .85}], ['tone', {type: 'square', from: 140, to: 32, seconds: .16, volume: .45}], ['noise', {from: 700, to: 90, attack: .04, seconds: 1.7, volume: .26, after: .14}]],
	// a bullet going into a body (dull) and into a skull (a sharp crack first), never the blade of `slash` (#556)
	hit_body: [['tone', {from: 190, to: 55, seconds: .11, volume: .7}], ['noise', {from: 1100, to: 180, seconds: .09, volume: .6}], ['noise', {type: 'bandpass', from: 700, to: 250, q: 2, seconds: .12, volume: .35, after: .03}]],
	hit_head: [['noise', {type: 'bandpass', from: 3800, to: 2200, q: 1.4, seconds: .045, volume: 1}], ['tone', {type: 'square', from: 900, to: 220, seconds: .04, volume: .25}], ['noise', {type: 'bandpass', from: 2400, to: 500, q: 1.2, seconds: .1, volume: .55, after: .035}], ['tone', {from: 160, to: 60, seconds: .09, volume: .4, after: .035}]],
	load: [['noise', {type: 'bandpass', from: 2600, to: 1500, q: 3, seconds: .05, volume: .5}], ['noise', {type: 'bandpass', from: 1700, to: 3200, q: 3, seconds: .06, volume: .6, after: .17}], ['tone', {from: 320, to: 140, seconds: .05, volume: .3, after: .17}]],
	empty: [['tone', {type: 'square', from: 1900, to: 1400, seconds: .025, volume: .12}]],
	bitten: [['noise', {type: 'bandpass', from: 900, to: 300, q: 2, attack: .02, seconds: .3, volume: .6}], ['tone', {type: 'sawtooth', from: 130, to: 70, seconds: .35, volume: .25}]]
};

/** Doors that make a noise: a roll-up shutter going up or down, slat after slat over the edge of its box, and one that is locked and only shakes */
export const DOORS = {
	shutter_roll: [
		['noise', {type: 'bandpass', from: 260, to: 420, q: .9, attack: .15, seconds: 2.1, volume: 1}],
		...Array.from({length: 27}, (_, i) => ['noise', {type: 'bandpass', from: 1500 + i % 3 * 420, to: 700, q: 1.6, seconds: .05, volume: 1.2 + i % 4 * .3, after: .05 + i * .083 + i % 2 * .012}]),
		['tone', {from: 130, to: 55, seconds: .16, volume: .5, after: 2.3}], ['noise', {from: 2200, to: 260, seconds: .16, volume: .7, after: 2.3}]
	],
	shutter_rattle: [0, .11, .2, .33].flatMap((after, i) => [
		['noise', {type: 'bandpass', from: 1900 - i * 160, to: 600, q: 1.4, seconds: .07, volume: 1.1 - i * .16, after}], ['tone', {from: 170, to: 80, seconds: .06, volume: .3 - i * .05, after}]
	])
};

/** Recorded sounds with several takes: one is picked at random, never the same twice in a row. bank -> the files, all in that folder */
export const TAKES = {
	...Object.fromEntries(Object.keys(GROUND).map(name => [`step_${name}`, {folder: 'steps', files: [1, 2, 3, 4].map(i => `step_${name}_${i}`)}])),
	...Object.fromEntries(['groan', 'moan', 'horde'].map(name => [name, {folder: 'zombie', files: [`${name}_1`, `${name}_1_low`, `${name}_1_high`]}])),
	bullet_body: {folder: 'fight', files: ['bullet_body_1', 'bullet_body_2']}
};

/** Takes that are pieces of longer recordings: bank -> [file, from, seconds]. One shot each, all of the same gun (#571) */
export const CUTS = {
	smg: [['rifle_indoor', 0, .2], ['rifle_indoor_burst', .003, .08], ['rifle_indoor_burst', .083, .088], ['rifle_indoor_burst', .172, .24]]
};
/** Only there to be cut up */
const Sources = ['rifle_indoor_burst'];

/** Of the waves that are seen to come ashore (#1400), loaded with the first of them. Which one: lib/game/waveSounds.ts */
const Waves = ['sea_hit_seawall', 'sea_hit_cliff', 'sea_burst_tetrapods', 'sea_drain_rocks', 'beach_wave_curl', 'beach_surf_rush', 'beach_backwash'];

/** Sounds that are only files, never made on the spot. folder -> names */
const RECORDED = {
	zombie: ['growl_raspy', 'gurgle', 'screech', 'chew', 'death_rattle', 'body_drop', 'shuffle', 'tongue_out', 'tongue_stick', 'tongue_back'],
	fight: ['zombie_snarl', 'zombie_fall', 'casing_ring', 'rifle_cock', 'rifle_indoor', 'rifle_indoor_burst', 'bullet_head', 'body_drop_concrete'],
	doors: ['door_creak', 'glass_break', 'door_slam'],
	steps: ['floor_collapse', 'glass_crunch'],   // a door bashed to pieces (#858); through a broken window (#781)
	scream: [   // of the living (#773), which one is lib/game/screams.ts
		'found_f_1', 'found_f_2', 'found_m_1', 'found_m_2', 'chase_f_1', 'chase_f_2', 'chase_m_1', 'chase_m_2', 'bitten_f_1', 'bitten_f_2', 'bitten_m_1', 'bitten_m_2', 'grunt_m_1'
	],
	ambience: ['mask_breath',   // one breath inside the helmet; how often and how hard is lib/game/breathing.ts
		'dog_bark', 'rooster', 'songbird', 'palm_leaf_fall', 'seabird', 'wave_slap', 'boat_knock',   // now and then around: lib/game/ambience.ts
		...Waves],
	engine: ['car_start', 'car_idle_loop', 'car_drive_loop', 'car_stop'], // loaded on first use by DriveSounds
	vehicle: [   // played by app/controls/DriveSounds.ts, not with the walking sounds (#539)
		'truck_start', 'truck_idle_loop', 'truck_rev', 'truck_drive_loop', 'truck_slowdown', 'truck_stop_clunk',
		'scooter_start', 'scooter_idle_loop', 'scooter_drive_loop', 'scooter_stop',
		'sportbike_start', 'sportbike_idle_loop', 'sportbike_low_loop', 'sportbike_mid_loop', 'sportbike_high_loop', 'sportbike_blip', 'sportbike_overrun',
		'door_clunk_1', 'door_clunk_2', 'tire_screech', 'crash_guardrail', 'crash_heavy',
		'rail_roll_loop', 'rail_motor_loop', 'rail_brake_loop', 'rail_clack', 'rail_door_open', 'rail_door_close'   // app/world/train/TrainSounds.ts
	]
};

/** How loud each is played: the files are not all equally loud (the step takes are about ten times the old made steps) */
export const LEVELS = {
	step_road: .14, step_tile: .12, step_soil: .1, mask_breath: .45, groan: .8, moan: .8, horde: .5, growl_raspy: .65, gurgle: .6, screech: .6, chew: .9,
	death_rattle: .6, body_drop: .8, found_f_1: .9, found_f_2: .9, found_m_1: .9, found_m_2: .9, chase_f_1: .9, chase_f_2: .9, chase_m_1: .9, chase_m_2: .9, bitten_f_1: .9, bitten_f_2: .9, bitten_m_1: .9, bitten_m_2: .9, grunt_m_1: .9, shuffle: .7, zombie_snarl: .9, zombie_fall: .6, casing_ring: .35, rifle_cock: .5, rifle_indoor: .7, door_creak: 1, glass_break: .9, floor_collapse: .9,
	door_slam: .9, glass_crunch: .8,
	dog_bark: .25, rooster: .2, songbird: .25, palm_leaf_fall: .3, seabird: .25, wave_slap: .35, boat_knock: .3,
	sea_hit_seawall: .6, sea_hit_cliff: .6, sea_burst_tetrapods: .75, sea_drain_rocks: .3, beach_wave_curl: .5, beach_surf_rush: .4, beach_backwash: .25,
	tongue_out: .8, tongue_stick: .9, tongue_back: .8,
	smg: .6, bullet_body: .7, bullet_head: .9, body_drop_concrete: 1
};

/** Whose knob each sound is under, beside the one for everything (#500) */
const GROUPS = {
	breath: ['mask_breath'],
	zombie: [...['groan', 'moan', 'horde'], ...RECORDED.zombie, 'zombie_snarl', 'zombie_fall', 'body_drop_concrete']
};
const groupOf = bank => Object.keys(GROUPS).find(group => GROUPS[group].includes(bank));

/** The river at the bank, as a share of its file: the file is some 24 dB louder than the wind's */
const RIVER = .25;

// The player's own volume knobs (#500), 0 to 1, kept on this machine
const VOLUME_KEY = 'street.volume', MASTER = .8;      // partmoor's own level: a knob at the top is as loud as before
const volumes = {all: 1, breath: 1, zombie: 1};
try {
	const kept = JSON.parse(localStorage.getItem(VOLUME_KEY));
	for (const key in volumes) if (kept?.[key] >= 0 && kept[key] <= 1) volumes[key] = kept[key];
} catch {}
const listeners = [];

export function getVolumes() { return {...volumes}; }

/** key: all, breath or zombie */
export function setVolume(key, value) {
	volumes[key] = Math.max(0, Math.min(1, value));
	try { localStorage.setItem(VOLUME_KEY, JSON.stringify(volumes)); } catch {}
	listeners.forEach(apply => apply());
}

/** Metres at which a sound somewhere around is half as loud (5 for the rest): the dead are to be heard from down the street (#491) */
const NEAR = {groan: 9, moan: 9, ...Object.fromEntries(Waves.map(name => [name, 12]))};

/** What else a gun is heard doing: under a roof the rifle has its own sound, and the empty case rings on the floor */
export function gunSounds(name, indoors) {
	if (name !== 'shot' && name !== 'rifle') return null;
	return {indoor: name === 'rifle' && indoors ? 'rifle_indoor' : null, casing: name === 'rifle' ? .55 : .4};
}

/** No two shots or bullets landing sound quite alike: a little higher or lower, louder or softer each time */
export function takeOf(name) {
	return ['shot', 'rifle', 'hit_body', 'hit_head'].includes(name) ? {pitch: .08, volume: .9 + Math.random() * .15} : {};
}

/** What is heard of a magazine being changed (#550), for `seconds`: out, in, then the slide. [seconds from now, sound] */
export function reloadSounds(seconds) {
	// as the hands do it (world/hands/reloadMoves.ts): the old one out, the new one in, the bolt
	return [[seconds * .22, 'load'], [seconds * .6, 'load'], [seconds * .72, 'rifle_cock']];
}

/** One of the dead taking hold (#556): the hands landing and its snarl up close. Not `bitten`, which is the teeth. fight: one of FIGHT, cue: a recorded one */
export function grabSounds() {
	return {fight: 'thud', cue: 'zombie_snarl'};
}

/** The sounds of one blow that was really thrown. `landed` is what the crowd's `hit` gave back: null for a miss */
export function blowSounds(weapon, shot, landed) {
	const hit = landed ? [shot ? 'hit_body' : weapon === '菜刀' || weapon === '柴刀' ? 'slash' : 'thud', ...(landed.felled ? ['fall'] : [])] : [];
	return [shot ? weapon === '步槍' || weapon === '舊卡賓槍' ? 'rifle' : 'shot' : 'swing', ...hit];
}

/** Every sound file the game plays: name -> {file: path in the library} */
export function soundFiles() {
	return Object.fromEntries([
		...Object.values(TAKES).flatMap(({folder, files}) => files.map(name => [folder, name])),
		...Object.entries(RECORDED).flatMap(([folder, names]) => names.map(name => [folder, name])),
		...Object.keys(FIGHT).map(name => ['fight', `fight_${name}`]),
		...Object.keys(DOORS).map(name => ['doors', name]),
		...['wind_loop', 'air_loop', 'wind_gust', 'river_loop'].map(name => ['ambience', name])
	].map(([folder, name]) => [name, {file: `base/sfx/${folder}/${name}.wav`}]));
}

/** A piece of a WAV file (16 bits) as a file of its own, as loud as the loudest and without clicks at its ends */
export function cutWav(bytes, from, seconds) {
	const view = new DataView(bytes);
	let at = 12, channels = 1, rate = 44100;
	while (view.getUint32(at) !== 0x64617461) {      // up to 'data'
		if (view.getUint32(at) === 0x666d7420) { channels = view.getUint16(at + 10, true); rate = view.getUint32(at + 12, true); }
		at += 8 + view.getUint32(at + 4, true) + view.getUint32(at + 4, true) % 2;
	}
	const all = Math.floor(view.getUint32(at + 4, true) / 2 / channels), first = Math.min(all, Math.round(from * rate));
	const frames = Math.min(all - first, Math.round(seconds * rate)), count = frames * channels, start = at + 8 + first * channels * 2;
	const out = new DataView(new ArrayBuffer(44 + count * 2)), size = count * 2;
	[[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]].forEach(([p, v]) => out.setUint32(p, v));
	[[4, 36 + size], [16, 16], [24, rate], [28, rate * channels * 2], [40, size]].forEach(([p, v]) => out.setUint32(p, v, true));
	[[20, 1], [22, channels], [32, channels * 2], [34, 16]].forEach(([p, v]) => out.setUint16(p, v, true));
	let peak = 1;
	for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(view.getInt16(start + i * 2, true)));
	const rise = rate * .001, fall = Math.min(frames * .5, rate * .04);
	for (let i = 0; i < count; i++) {
		const frame = Math.floor(i / channels), ends = Math.min(1, frame / rise, (frames - 1 - frame) / fall);
		out.setInt16(44 + i * 2, view.getInt16(start + i * 2, true) / peak * 28000 * ends, true);
	}
	return out.buffer;
}

/** The table partmoor loads: the takes of one sound under one name, each sound at its level */
export function soundBanks(files = soundFiles()) {
	const banks = {};
	for (const [name, {file}] of Object.entries(files)) {
		if (file.startsWith('base/sfx/vehicle/') || file.startsWith('base/sfx/engine/') || Sources.includes(name) || Waves.includes(name)) continue;
		const bank = Object.keys(TAKES).find(one => TAKES[one].files.includes(name)) ?? name;
		(banks[bank] ??= {files: [], volume: LEVELS[bank] ?? 1, group: groupOf(bank)}).files.push(file);
	}
	return banks;
}

/** Asks the library for the files; whatever fails stays made on the spot, or silent with `load` (path in the library -> bytes) */
async function loadFiles(sound, load) {
	const table = soundBanks();
	if (load) {
		loadCuts(sound, load);
		// steps, blows and wind first: the dead's voices are bigger and can come a moment later
		const later = ([, {files}]) => files[0].includes('/zombie/');
		for (const part of [Object.entries(table).filter(one => !later(one)), Object.entries(table).filter(later)]) {
			const urls = {};
			await Promise.all(part.flatMap(([, {files}]) => files).map(async file => {
				try { urls[file] = URL.createObjectURL(new Blob([await load(file)], {type: 'audio/wav'})); } catch (e) { console.error(`No sound ${file}`, e); }
			}));
			const got = part.map(([name, e]) => [name, {...e, files: e.files.filter(file => urls[file])}]).filter(([, e]) => e.files.length);
			await sound.load(Object.fromEntries(got), file => urls[file]);
			Object.values(urls).forEach(url => URL.revokeObjectURL(url));
		}
		return;
	}
	try {
		const response = await fetch(`${LIBRARY}r/${SFX_COMMIT}.json`);
		if (!response.ok) throw new Error(`${response.status}`);
		const {files} = await response.json();
		await sound.load(table, path => `${LIBRARY}o/${files[path]}`);
	} catch (e) { console.warn('Sound files are not available, making the sounds instead', e); }
}

/** The shots of CUTS, each piece a sound of its own */
async function loadCuts(sound, load) {
	for (const [bank, cuts] of Object.entries(CUTS)) {
		const files = {};
		await Promise.all(cuts.map(async ([name, from, seconds]) => {
			try { files[`${name} ${from}`] = URL.createObjectURL(new Blob([cutWav(await load(`base/sfx/fight/${name}.wav`), from, seconds)], {type: 'audio/wav'})); } catch (e) { console.error(`No sound ${name}`, e); }
		}));
		await sound.load({[bank]: {files: Object.keys(files), volume: LEVELS[bank]}}, name => files[name]);
		Object.values(files).forEach(url => URL.revokeObjectURL(url));
	}
}

/** `load` as for `createStreetSounds`. Until a file is there its sound is not played */
async function loadWaves(sound, load) {
	await Promise.all(Waves.map(async name => {
		let url = null;
		try {
			url = URL.createObjectURL(new Blob([await load(`base/sfx/ambience/${name}.wav`)], {type: 'audio/wav'}));
			await sound.load({[name]: {files: [name], volume: LEVELS[name]}}, () => url);
		} catch (e) { console.error(`No sound ${name}`, e); }
		if (url) URL.revokeObjectURL(url);
	}));
}

let micWanted = false;
/** The body camera's microphone on the chest (#403): everything squeezed together and the highs gone */
export function setBodycamMic(on) { micWanted = !!on; }

/** Loudest a sample may leave the game: a crash used to come out above 1, where a speaker crackles (#597) */
const CEILING = .97, KNEE = .7, ROOM = 4;
/** As it is up to KNEE, then bent towards CEILING, for samples of up to ROOM */
export const roundOff = x => Math.sign(x) * (Math.abs(x) <= KNEE ? Math.abs(x) : KNEE + (CEILING - KNEE) * Math.tanh((Math.abs(x) - KNEE) / (CEILING - KNEE)));

/** Puts a filter, a squeeze of its own and a last stop against crackling behind everything partmoor plays, once, and turns them as wanted.
    自己寫 最後一關防破音：partmoor 的 `sound` 最後的壓縮器擋不住瞬間的尖峰 */
export function createMic(sound) {
	let low = null, squeeze = null, on = null;
	return () => {
		if (!sound.out || on === micWanted) return;
		if (!low) {
			const context = sound.context, shrink = context.createGain(), top = context.createWaveShaper();
			low = context.createBiquadFilter(); low.type = 'lowpass';
			squeeze = context.createDynamicsCompressor();
			// a shaper knows only -1 to 1
			shrink.gain.value = 1 / ROOM;
			top.curve = Float32Array.from({length: 8193}, (_, i) => roundOff((i / 4096 - 1) * ROOM));
			sound.out.disconnect(); sound.out.connect(low); low.connect(squeeze); squeeze.connect(shrink); shrink.connect(top); top.connect(context.destination);
		}
		on = micWanted;
		low.frequency.value = on ? 3800 : 20000;
		squeeze.threshold.value = on ? -32 : -16; squeeze.ratio.value = on ? 12 : 6;
	};
}

/** load: gives the bytes of a file of the library; with it nothing is made on the spot */
export function createStreetSounds(load) {
	// a burst alone is eleven shots a second, and each may hit something
	const sound = Partmoor.createSound({maxPerSecond: 40});
	const mic = createMic(sound);
	let walked = 0, wind = null, air = null, inside = null, stream = null, streamAt = 0, quiet = false, gust = 4, asked = false, askedWaves = false;
	try { quiet = localStorage.getItem('street.muted') === '1'; } catch {}
	sound.mute(quiet);
	const turn = () => { sound.setVolume(MASTER * volumes.all); for (const group in GROUPS) sound.setGroup(group, volumes[group]); };
	turn();
	listeners.push(turn);
	// phones only allow sound from inside a tap or a key press
	// the files are asked for then too, not before anyone is there to hear them
	const wake = () => { if (!document.hidden && sound.start() && !asked) { asked = true; loadFiles(sound, load); } };
	/** an endless background: its file if it is here, at a share of the file's own loudness, or filtered noise */
	const background = (name, numbers, under) => sound.has(name)
		? {handle: sound.loop(name), open: 1, under: under / numbers.volume}
		: {handle: sound.hum(numbers), open: numbers.volume, under};
	for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, wake, {capture: true, passive: true});
	document.addEventListener('visibilitychange', () => { if (document.hidden) sound.context?.suspend(); else if (sound.context) sound.start(); });
	return {
		get quiet() { return quiet; },
		/** for a game's own nodes: what leads into the one volume, or null before the first tap */
		get graph() { return sound.out ? {context: sound.context, out: sound.out, direct: sound.direct, muffle: k => sound.muffle(k), quiet} : null; },
		toggle() { quiet = !quiet; sound.mute(quiet); try { localStorage.setItem('street.muted', quiet ? '1' : '0'); } catch {} return quiet; },
		/** silences the wind until the next update */
		stop() { wind?.handle.stop(); air?.handle.stop(); stream?.stop(); wind = air = stream = null; streamAt = walked = 0; },
		/** running water nearby: 0 none, 1 right beside it (lib/game/riverSound.ts). Only the recorded file, nothing is made up without it */
		river(amount) {
			if (!sound.on || !sound.has('river_loop')) return;
			const volume = amount * RIVER;
			if (!stream && volume) { stream = sound.loop('river_loop', {volume: 0}); streamAt = 0; }
			if (stream && volume !== streamAt) { streamAt = volume; stream.set({volume}, 1); }
		},
		/** one of FIGHT, at the player's own hands */
		fight(name) { if (sound.has(`fight_${name}`)) sound.play(`fight_${name}`, takeOf(name)); else if (!load) for (const [make, numbers] of FIGHT[name]) sound[make](numbers); },
		/** one round of a burst, and what it went into: 'head', 'body' or null */
		burst(hit, isHeard = true) {
			if (!isHeard) { /* too soon after the last one */ } else if (sound.has('smg')) sound.play('smg', {pitch: .04, volume: .9 + Math.random() * .1}); else this.fight('rifle');
			if (hit) sound.play(hit === 'head' ? 'bullet_head' : 'bullet_body', {pitch: .08});
		},
		/** one of DOORS, or a recorded door */
		door(name) { if (sound.has(name)) sound.play(name); else if (!load) for (const [make, numbers] of DOORS[name] ?? []) sound[make](numbers); },
		/** a recorded sound at the player's own place */
		cue(name) { sound.play(name, {pitch: .05}); },
		/** where the player stands and looks, metres */
		ear(x, z, fx, fz) { sound.setEar({x, z, fx, fz}); },
		/** one breath of the player's own, muffled by the helmet */
		breathe(volume, rate) { sound.play('mask_breath', {volume, rate, pitch: .04}); },
		/** a recorded sound somewhere around: quieter and duller far off, to the left or right */
		voice(name, at, volume = 1) { sound.play(name, {at, volume, pitch: .08, near: NEAR[name] ?? 5, range: 45}); },
		/** a wave that comes ashore there: one of `Waves`, and the plain slap until those are here */
		wave(name, at, volume) {
			if (!sound.on) return;
			if (!askedWaves && load) { askedWaves = true; loadWaves(sound, load); }
			this.voice(sound.has(name) ? name : 'wave_slap', at, volume);
		},
		/** every frame: metres walked on a floor this frame, which floor, whether there is a house around the player,
		    and whether a foot came down, for callers that count their own steps (left out, a step is every STRIDE metres);
		    loudness scales the step only, under 1 for someone sneaking */
		update(dt, metres, floor, indoors, footfall, loudness = 1) {
			if (!sound.on) return;
			mic();
			if (!wind && (!load || sound.has('wind_loop') && sound.has('air_loop'))) {      // or the files are still on their way
				wind = background('wind_loop', {frequency: 260, volume: .09}, .025);
				air = background('air_loop', {type: 'bandpass', frequency: 900, q: .5, volume: .015}, .003);
				inside = null;
			}
			if (wind && inside !== indoors) { inside = indoors; for (const b of [wind, air]) b.handle.set({volume: indoors ? b.under : b.open}, .6); }
			if ((gust -= dt) < 0) {
				gust = 5 + Math.random() * 9;
				if (!indoors && !load && !sound.has('wind_gust')) sound.noise({type: 'bandpass', from: 300 + Math.random() * 300, to: 700, q: .8, attack: 1.2, seconds: 2.2, volume: .06});
				else if (!indoors) sound.play('wind_gust', {pitch: .2});
			}
			if (footfall === undefined) {
				if (!metres) { walked = STRIDE * .6; return; }      // the first step comes soon after setting off
				walked += metres;
				if ((footfall = walked >= STRIDE)) walked %= STRIDE;
			}
			if (!footfall) return;
			const s = GROUND[floor], louder = loudness * (.8 + Math.random() * .4);
			if (sound.has(`step_${floor}`)) sound.play(`step_${floor}`, {volume: louder, pitch: .15});
			else if (!load) sound.noise({...s, from: s.from * (.85 + Math.random() * .3), volume: s.volume * louder});
		}
	};
}
