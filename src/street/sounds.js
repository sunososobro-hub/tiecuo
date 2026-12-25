// What the street sounds like: the player's steps and the air around them, through partmoor's `sound`.
// meshmoor has no footstep or ambience files yet, so both are made on the spot; swap in `sound.load` when it does.
const STRIDE = .75;      // metres per step when walking
const GROUND = {          // each kind of floor: how a step on it sounds
	road: {from: 2400, to: 320, seconds: .09, volume: .34},
	tile: {from: 4200, to: 700, seconds: .06, volume: .3},
	soil: {from: 1100, to: 160, seconds: .13, volume: .3}
};

export function createStreetSounds() {
	const sound = Partmoor.createSound();
	let walked = 0, wind = null, air = null, inside = null, quiet = false, gust = 4;
	try { quiet = localStorage.getItem('street.muted') === '1'; } catch {}
	sound.mute(quiet);
	// phones only allow sound from inside a tap or a key press
	const wake = () => { if (!document.hidden) sound.start(); };
	for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, wake, {capture: true, passive: true});
	document.addEventListener('visibilitychange', () => { if (document.hidden) sound.context?.suspend(); else if (sound.context) sound.start(); });
	return {
		get quiet() { return quiet; },
		toggle() { quiet = !quiet; sound.mute(quiet); try { localStorage.setItem('street.muted', quiet ? '1' : '0'); } catch {} return quiet; },
		/** silences the wind until the next update */
		stop() { wind?.stop(); air?.stop(); wind = air = null; walked = 0; },
		/** every frame: metres walked on a floor this frame, which floor, whether there is a house around the player,
		    and whether a foot came down, for callers that count their own steps (left out, a step is every STRIDE metres);
		    loudness scales the step only, under 1 for someone sneaking */
		update(dt, metres, floor, indoors, footfall, loudness = 1) {
			if (!sound.on) return;
			if (!wind) { wind = sound.hum({frequency: 260, volume: .09}); air = sound.hum({type: 'bandpass', frequency: 900, q: .5, volume: .015}); inside = null; }
			if (inside !== indoors) { inside = indoors; wind.set({volume: indoors ? .025 : .09}, .6); air.set({volume: indoors ? .003 : .015}, .6); }
			if ((gust -= dt) < 0) { gust = 5 + Math.random() * 9; if (!indoors) sound.noise({type: 'bandpass', from: 300 + Math.random() * 300, to: 700, q: .8, attack: 1.2, seconds: 2.2, volume: .06}); }
			if (footfall === undefined) {
				if (!metres) { walked = STRIDE * .6; return; }      // the first step comes soon after setting off
				walked += metres;
				if ((footfall = walked >= STRIDE)) walked %= STRIDE;
			}
			if (footfall) { const s = GROUND[floor]; sound.noise({...s, from: s.from * (.85 + Math.random() * .3), volume: s.volume * loudness * (.8 + Math.random() * .4)}); }
		}
	};
}
