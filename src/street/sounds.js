// What the street sounds like: the player's steps and the air around them, through partmoor's `sound`.
// The files come from meshmoor's base/sfx (made from the numbers here by tools/export_sounds.mjs: change one, make them again).
// In /street/ a file that has not arrived, or cannot, is made on the spot instead. The map gives `load`, which has a copy of each file for that.
const LIBRARY = 'https://models.jovenven.com/', SFX_COMMIT = '46b8e41d7bc9b3330e5eefec696224088965521f';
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

/** The sounds of one blow that was really thrown. `landed` is what the crowd's `hit` gave back: null for a miss */
export function blowSounds(weapon, shot, landed) {
	const hit = landed ? [weapon === '菜刀' || weapon === '柴刀' || shot ? 'slash' : 'thud', ...(landed.felled ? ['fall'] : [])] : [];
	return [shot ? weapon === '步槍' || weapon === '舊卡賓槍' ? 'rifle' : 'shot' : 'swing', ...hit];
}

/** Every sound file the game plays: name -> {file: path in the library} */
export function soundFiles() {
	return Object.fromEntries([
		...Object.keys(GROUND).map(name => ['steps', `step_${name}`]),
		...Object.keys(FIGHT).map(name => ['fight', `fight_${name}`]),
		...Object.keys(DOORS).map(name => ['doors', name]),
		...['wind_loop', 'air_loop', 'wind_gust'].map(name => ['ambience', name])
	].map(([folder, name]) => [name, {file: `base/sfx/${folder}/${name}.wav`}]));
}

/** Asks the library for the files; whatever fails stays made on the spot, or silent with `load` (path in the library -> bytes) */
async function loadFiles(sound, load) {
	const table = soundFiles();
	if (load) {
		const entries = Object.entries(table), urls = {};
		await Promise.all(entries.map(async ([, {file}]) => {
			try { urls[file] = URL.createObjectURL(new Blob([await load(file)], {type: 'audio/wav'})); } catch (e) { console.error(`No sound ${file}`, e); }
		}));
		await sound.load(Object.fromEntries(entries.filter(([, {file}]) => urls[file])), file => urls[file]);
		return Object.values(urls).forEach(url => URL.revokeObjectURL(url));
	}
	try {
		const response = await fetch(`${LIBRARY}r/${SFX_COMMIT}.json`);
		if (!response.ok) throw new Error(`${response.status}`);
		const {files} = await response.json();
		await sound.load(table, path => `${LIBRARY}o/${files[path]}`);
	} catch (e) { console.warn('Sound files are not available, making the sounds instead', e); }
}

let micWanted = false;
/** The body camera's microphone on the chest (#403): everything squeezed together and the highs gone */
export function setBodycamMic(on) { micWanted = !!on; }

/** Puts a filter and a squeeze of its own behind everything partmoor plays, once, and turns them as wanted */
function createMic(sound) {
	let low = null, squeeze = null, on = false;
	return () => {
		if (!sound.out || !low && !micWanted || low && on === micWanted) return;
		if (!low) {
			const context = sound.context;
			low = context.createBiquadFilter(); low.type = 'lowpass';
			squeeze = context.createDynamicsCompressor();
			sound.out.disconnect(); sound.out.connect(low); low.connect(squeeze); squeeze.connect(context.destination);
		}
		on = micWanted;
		low.frequency.value = on ? 3800 : 20000;
		squeeze.threshold.value = on ? -32 : -16; squeeze.ratio.value = on ? 12 : 6;
	};
}

/** load: gives the bytes of a file of the library; with it nothing is made on the spot */
export function createStreetSounds(load) {
	const sound = Partmoor.createSound();
	const mic = createMic(sound);
	let walked = 0, wind = null, air = null, inside = null, quiet = false, gust = 4, asked = false;
	try { quiet = localStorage.getItem('street.muted') === '1'; } catch {}
	sound.mute(quiet);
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
		toggle() { quiet = !quiet; sound.mute(quiet); try { localStorage.setItem('street.muted', quiet ? '1' : '0'); } catch {} return quiet; },
		/** silences the wind until the next update */
		stop() { wind?.handle.stop(); air?.handle.stop(); wind = air = null; walked = 0; },
		/** one of FIGHT, at the player's own hands */
		fight(name) { if (sound.has(`fight_${name}`)) sound.play(`fight_${name}`); else if (!load) for (const [make, numbers] of FIGHT[name]) sound[make](numbers); },
		/** one of DOORS */
		door(name) { if (sound.has(name)) sound.play(name); else if (!load) for (const [make, numbers] of DOORS[name]) sound[make](numbers); },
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
