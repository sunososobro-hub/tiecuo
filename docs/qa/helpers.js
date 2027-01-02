// First command of a run: sh docs/qa/send.sh "$(cat docs/qa/helpers.js)". Positions are map units; near Green Island 1 m ≈ 1.084.
p.h = {
	// the state: seconds, player, the nearest of the living [index, mood, metres, held], the dead
	st: () => p.evaluate(() => {
		const q = __qa, g = q.game, c = q.place.controls, me = q.last;
		const d = h => Math.round(Math.hypot(h.x - me.x, h.z - me.z) / 1.084 * 10) / 10;
		return {t: Math.round(g.time), ll: c.getLatLon(), ride: !!c.ride, indoors: c.collision.isIndoors(me.x, me.z, c.feetHeight),
			deep: c.collision.isDeep(me.x, me.z), left: document.querySelector('.infect-top b')?.textContent,
			humans: g.humans.map((h, i) => [i, h.mood, d(h), h.held || '']).sort((a, b) => a[2] - b[2]).slice(0, 8), dead: g.turned.map(d),
			buttons: [...document.querySelectorAll('[data-place]')].filter(b => b.offsetWidth).map(b => b.innerText),
			say: document.querySelector('.infect-say:not([hidden])')?.textContent};
	}),
	// stands `far` metres from one of the living who is out in the open, facing them
	tp: (far = 3) => p.evaluate(far => {
		const q = __qa, c = q.place.controls;
		const open = (x, z) => !c.collision.isDeep(x, z) && !c.collision.isIndoors(x, z, c.feetHeight);
		for (const h of q.game.humans.filter(h => !h.held && open(h.x, h.z))) {
			for (let i = 0; i < 16; i++) {
				const a = i / 16 * Math.PI * 2, x = h.x + Math.cos(a) * far * 1.084, z = h.z + Math.sin(a) * far * 1.084;
				if (open(x, z)) {
					c.stepTo(x, z);
					const turn = Math.atan2(h.z - z, h.x - x) - c.walkYaw;
					c.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0);
					return q.game.humans.indexOf(h);
				}
			}
		}
		return null;
	}, far)
};
return p.h.st();
