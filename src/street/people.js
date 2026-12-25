// The people of the street and the player's own hands: who they are comes from partmoor's `people`, how they move from the library's clips.
// Wounds and dead skin are painted by the shader on the body at rest, so any person can get any wound at any moment.
import * as THREE from 'three';
import {BLOW, reached, strike} from './melee.js';

const DATA = 'styles/taiwan/realistic/characters/people/', CAST = 'styles/modern/realistic/characters/';
const BAG = 'styles/modern/realistic/props/duffel_bag_mid.glb';
const WALK = 1.15, FLEE = 3.1, SHAMBLE = .75, REACH = .95, SEES = 13, SCARED = 5.5, INCUBATE = 75, HOOD = [21, 9];      // metres per second, metres, seconds from bite to turning, how far from the middle of the street the living go
export const WOUND = {none: 0, bite: 1, cut: 2, bandage: 3};

const NOISE = `
	float pHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
	float pNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
		return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
			mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// where things are on the one picture everybody shares: faces and arms on the left, then hair, eyes and cloth
const DEAD = `
	bool skin = vPicture.x < .75 || (vPicture.x < .875 && vPicture.y > .75), eye = vPicture.x > .75 && vPicture.x < .875 && vPicture.y > .5 && vPicture.y < .75, cloth = vPicture.x > .875 && vPicture.y > .5;
	float blotch = pNoise(vRest * 26.) * .6 + pNoise(vRest * 70.) * .4;
	if (skin && uDead > 0.) {
		float grey = dot(diffuseColor.rgb, vec3(.3, .55, .15)), vein = smoothstep(.035, .0, abs(pNoise(vRest * 34. + 7.) - .5)) * smoothstep(.45, .7, blotch);
		vec3 dead = mix(vec3(.74, .84, .68), vec3(.52, .44, .5), smoothstep(.45, .75, blotch)) * grey * (1. - .55 * vein), blood = vec3(.085, .005, .004);
		if (vRest.y > 1.42) {
			vec2 at = vec2(fract(vPicture.x * 4.), fract(vPicture.y * 2.));
			dead *= 1. - .72 * max(smoothstep(.075, .02, length((at - vec2(.42, .35)) * vec2(1., 1.5))), smoothstep(.075, .02, length((at - vec2(.578, .35)) * vec2(1., 1.5))));
			float run = .05 + .16 * pNoise(vec3(at.x * 75., 3., uWho)), side = smoothstep(.075, .045, abs(at.x - .5));
			dead = mix(dead, blood, side * max(smoothstep(.035, .012, abs(at.y - .578)), step(.578, at.y) * smoothstep(run, run - .03, at.y - .578)) * .92);
		}
		if (vRest.y < 1.) dead = mix(dead, blood, smoothstep(.42, .6, blotch) * smoothstep(1., .86, vRest.y) * .85);
		diffuseColor.rgb = mix(diffuseColor.rgb, dead, uDead);
	}
	if (skin && vRest.y > 1.42 && uMask > .5) {
		vec2 at = vec2(fract(vPicture.x * 4.), fract(vPicture.y * 2.)) - vec2(.5, .56); float inside = max(abs(at.x) - .125 + at.y * at.y * 2.2, abs(at.y) - .115);
		float loop = step(.12, abs(at.x)) * step(abs(at.x), .24) * smoothstep(.007, .003, min(abs(at.y + .1 + (abs(at.x) - .12) * .5), abs(at.y - .06 + (abs(at.x) - .12) * 1.2)));
		diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.38, .62, .72) * (.8 + .2 * smoothstep(.0, .4, abs(sin(at.y * 95.)))), smoothstep(.004, -.002, inside)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.7), loop * .8);
	}
	if (skin && uGlove > .5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .22, .5) * (.85 + .3 * blotch), smoothstep(.94, .93, vRest.y));
	if (eye) diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.62, .6, .4), diffuseColor.rgb, .18), uDead);
	if (cloth && uDead > 0.) {
		diffuseColor.rgb *= 1. - .4 * uDead * smoothstep(.4, .7, blotch);
		float chest = smoothstep(.17, .0, length((vRest.xy - vec2(.015, 1.38)) * vec2(1.25, .6))) * step(0., vRest.z);
		diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .004, .003), uDead * smoothstep(.52, .66, chest * .6 + (pNoise(vec3(vRest.x * 60., vRest.y * 14., uWho)) * .6 + blotch * .4) * .55) * .88);
	}`;
const HURT = `
	if (uWound.w > .5 && BARE) {
		vec3 off = vRest - uWound.xyz; float along = dot(off, uArm), far = length(off), rough = pNoise(vRest * 160.) - .5;
		vec3 around = off - along * uArm; float across = dot(around, uSide), r = length(vec2(along, across * 1.15)) + rough * .006;
		vec3 raw = vec3(.2, .01, .008), sore = vec3(.45, .09, .08);
		if (far < .13) {
			if (uWound.w < 1.5) {
				float turn = atan(across, along), teeth = smoothstep(.25, .6, abs(sin(turn * 5.))) * smoothstep(.12, .4, abs(sin(turn)));
				diffuseColor.rgb = mix(diffuseColor.rgb, sore, smoothstep(.052, .02, r) * .75);
				diffuseColor.rgb = mix(diffuseColor.rgb, raw, max(smoothstep(.0075, .003, abs(r - .026)) * teeth, smoothstep(.014, .004, r) * .7));
				float drop = smoothstep(.006, .002, abs(across - .012 + rough * .006)) * step(0., along) * smoothstep(.1, .06, along);
				diffuseColor.rgb = mix(diffuseColor.rgb, raw, drop * .85 * step(far, .1));
			} else if (uWound.w < 2.5) {
				float line = abs(across - along * .45 + rough * .004), ends = smoothstep(.05, .03, abs(along));
				diffuseColor.rgb = mix(diffuseColor.rgb, sore, smoothstep(.016, .004, line) * ends * .7);
				diffuseColor.rgb = mix(diffuseColor.rgb, raw, smoothstep(.0045, .002, line) * ends);
			} else if (abs(along) < .05) {
				float wrap = smoothstep(.0, .25, abs(sin((along + across * .35) * 210.)));
				diffuseColor.rgb = vec3(.72, .69, .62) * (.68 + .32 * wrap) * (1. + rough * .15);
				diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35, .05, .03), smoothstep(.022, .006, r) * .7);
			}
		}
	}`;

/** Lets a material carry wounds; `state` keeps the uniforms to change later */
function paint(material, state, body) {
	material.onBeforeCompile = shader => {
		Object.assign(shader.uniforms, state);
		shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec2 vPicture;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vPicture = uv;');
		shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec2 vPicture; uniform float uDead, uWho, uMask, uGlove; uniform vec4 uWound; uniform vec3 uArm, uSide;' + NOISE)
			.replace('#include <color_fragment>', '#include <color_fragment>\n' + (body ? DEAD : '') + HURT.replace('BARE', body ? 'skin' : 'true'))
			.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (body ? 'if (eye) totalEmissiveRadiance += vec3(.3, .27, .1) * uDead;' : ''));
	};
	material.customProgramCacheKey = () => 'people' + body;
	return material;
}
const uniforms = who => ({uDead: {value: 0}, uWho: {value: who}, uMask: {value: 0}, uGlove: {value: 0}, uWound: {value: new THREE.Vector4(0, 0, 0, WOUND.none)}, uArm: {value: new THREE.Vector3(0, -1, 0)}, uSide: {value: new THREE.Vector3(1, 0, 0)}});

const safe = name => THREE.PropertyBinding.sanitizeNodeName(name);
const between = a => Math.atan2(Math.sin(a), Math.cos(a));

/** @param url library path -> address  @param world {blocked(x, z, y), floor(x, z, y)} */
export async function createCrowd({scene, url, loader, textures, world, level = 0}) {
	const bin = path => fetch(url(path)).then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.arrayBuffer(); });
	const [male, female, picture, moves, luggage] = await Promise.all([bin(DATA + 'male.bin'), bin(DATA + 'female.bin'), textures.loadAsync(url(DATA + 'people.webp')), loader.loadAsync(url(CAST + 'people_clips.glb')), loader.loadAsync(url(BAG))]);
	picture.flipY = false; picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 4;
	const maker = Partmoor.createPeople({male, female}), clips = Object.fromEntries(moves.animations.map(c => [c.name, c])), all = [];
	const shade = new THREE.MeshBasicMaterial({map: blob(), transparent: true, depthWrite: false, opacity: .55}), disc = new THREE.PlaneGeometry(.95, .95).rotateX(-Math.PI / 2);

	// hung by its top from the hand
	const bag = new THREE.Group(), size = new THREE.Box3().setFromObject(luggage.scene), fit = .46 / Math.max(size.max.x - size.min.x, size.max.z - size.min.z); luggage.scene.scale.setScalar(fit); luggage.scene.position.y = -size.max.y * fit; bag.add(luggage.scene);
	const grip = new THREE.Vector3();

	/** who: {seed, sex, x, z, yaw, dead, wound, arm 'L' | 'R', walk: [[x, z], ...]} */
	function add(who) {
		const made = maker.make(who.seed, {level, sex: who.sex}), {mesh: data} = made, g = new THREE.BufferGeometry(), state = uniforms(who.seed);
		for (const [name, array, size] of [['position', data.position, 3], ['normal', data.normal, 3], ['uv', data.uv, 2], ['color', data.color.map(c => Math.pow(c, 2.2)), 3], ['skinIndex', data.joints, 4]]) g.setAttribute(name, new THREE.BufferAttribute(array, size));      // the part's colours are meant for the picture as it is stored, so they are made linear here
		g.setAttribute('skinWeight', new THREE.BufferAttribute(data.weights, 4, true)); g.setIndex(new THREE.BufferAttribute(data.indices, 1));
		const bones = made.bones.map(b => { const o = new THREE.Bone(); o.name = safe(b.name); o.position.fromArray(b.position); return o; });
		made.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
		const material = paint(new THREE.MeshStandardMaterial({map: picture, vertexColors: true, roughness: .82, alphaTest: .45, side: THREE.DoubleSide}), state, true);
		const mesh = new THREE.SkinnedMesh(g, material), group = new THREE.Group(), foot = new THREE.Mesh(disc, shade); mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
		mesh.scale.setScalar(made.tall); foot.position.y = .02; group.add(mesh, foot); scene.add(group);
		// the motions move the hips from where these hips are
		const mixer = new THREE.AnimationMixer(mesh), rest = made.bones[0].position, actions = {};
		const person = {...who, tall: made.tall, y: 0, yaw: who.yaw ?? 0, yawHome: who.yaw ?? 0, group, mesh, state, bones: Object.fromEntries(bones.map(b => [b.name, b])), action: null, name: who.name, dead: false, bitten: 0, wait: 0, next: 0, busy: 0, look: 0, den: [who.x, who.z],
			play(name, {once, fade = .25} = {}) {
				if (person.action === name) return; person.action = name;
				if (!actions[name]) { const clip = clips[name].clone(); for (const t of clip.tracks) if (t.name.endsWith('.position')) for (let i = 0; i < t.values.length; i++) t.values[i] += rest[i % 3]; actions[name] = mixer.clipAction(clip); }
				for (const [k, a] of Object.entries(actions)) if (k !== name) a.fadeOut(fade);
				const a = actions[name].reset().fadeIn(fade); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = !!once; a.play();
			},
			hurt(kind, arm = person.arm ?? 'L') {
				person.wound = kind; person.arm = arm; if (kind === WOUND.bite) person.bitten ||= .01; const from = made.bones.find(b => b.name === 'Forearm.' + arm).at, to = made.bones.find(b => b.name === 'Grip.' + arm).at;
				place(state, data.position, new THREE.Vector3(...from).lerp(new THREE.Vector3(...to), .5), new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize(), new THREE.Vector3(arm === 'L' ? -.6 : .6, 0, .8), kind);
			},
			/** what a careful person puts on */
			protect() { state.uMask.value = state.uGlove.value = 1; if (bag && !person.bag) scene.add(person.bag = bag.clone()); },
			/** walk to one's own door, go in and shut it; `door` is {x, z, set(open)} */
			goHome(door) { person.door = door; person.wait = 0; },
			die() { person.dead = true; state.uDead.value = 1; }};
		person.mixer = mixer; mixer.timeScale = .92 + (who.seed * 37 % 17) / 100; if (who.wound) person.hurt(who.wound, who.arm); if (who.away) group.visible = false; if (who.dead) person.die();
		person.play(who.dead ? 'ZIdle' : 'Idle', {fade: 0}); mixer.update(who.seed % 5); all.push(person); return person;
	}

	/** One step towards a point, sliding along walls; false when it did not get anywhere */
	function walk(p, x, z, speed, dt) {
		const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < .05) return false;
		const mx = dx / d * speed * dt, mz = dz / d * speed * dt; let moved = 0;
		const out = (at, by, end) => !p.dead && Math.abs(at + by) > end && at * by > 0;
		if (!out(p.x, mx, HOOD[0]) && !world.blocked(p.x + mx, p.z, p.y)) { p.x += mx; moved += Math.abs(mx); } if (!out(p.z, mz, HOOD[1]) && !world.blocked(p.x, p.z + mz, p.y)) { p.z += mz; moved += Math.abs(mz); }
		p.turnTo = Math.atan2(dx, dz); return moved > speed * dt * .3;
	}
	const near = (p, list) => { let best = null, d = Infinity; for (const o of list) if (o !== p) { const e = Math.hypot(o.x - p.x, o.z - p.z); if (e < d && Math.abs(o.y - p.y) < 1) { d = e; best = o; } } return [best, d]; };

	function living(p, dt, dead, me) {
		if (p.bitten && (p.bitten += dt) > (p.incubate ?? INCUBATE)) { p.busy = 2.6; p.play('Turn', {once: true}); p.turning = true; return; }
		const [threat, d] = near(p, dead);
		if (threat && d < (p.careful ? SCARED * 1.6 : SCARED * .6)) { if (walk(p, p.x + (p.x - threat.x), p.z + (p.z - threat.z) * .3, FLEE, dt)) p.play('Run'); else { p.play('Fear'); p.turnTo = Math.atan2(threat.x - p.x, threat.z - p.z); } return; }
		if (p.door) {
			const {x, z, set} = p.door, side = Math.sign(z), out = [x, z - side * .9], inside = [x, z + side * 1.1];
			if (!p.entering && (Math.hypot(out[0] - p.x, out[1] - p.z) < .35 || (p.lost = walk(p, ...out, WALK * 1.25, dt) ? 0 : (p.lost ?? 0) + dt) > 4)) { p.entering = true; p.lost = 0; set(true); }
			if (p.entering && (Math.hypot(inside[0] - p.x, inside[1] - p.z) < .3 || (p.lost = walk(p, ...inside, WALK, dt) ? 0 : (p.lost ?? 0) + dt) > 2)) { set(false); p.away = true; p.door = null; p.entering = false; }
			return p.play('Walk');
		}
		const mx = p.x - me.x, mz = p.z - me.z, gap = Math.hypot(mx, mz);
		if (p.careful && !me.fly && gap < 2.3 && gap > .05) { const moved = walk(p, p.x + mx, p.z + mz * .2, WALK, dt); p.turnTo = Math.atan2(-mx, -mz); return p.play(moved ? 'Walk' : 'Idle'); }
		if (p.walk && (p.wait -= dt) <= 0) {
			const [x, z] = p.walk[p.next % p.walk.length];
			if (Math.hypot(x - p.x, z - p.z) < .3 || !walk(p, x, z, WALK, dt)) { p.next++; p.wait = 3 + p.seed % 5; } else return p.play('Walk');
		}
		p.play('Idle'); if (!p.walk) p.turnTo = p.friend && !p.friend.away && !p.friend.dead ? Math.atan2(p.friend.x - p.x, p.friend.z - p.z) : p.yawHome;
	}
	function hunting(p, dt, alive, me, onBite) {
		const [target, d] = near(p, me.fly ? alive : [...alive, me]);
		if (target && d < REACH) { p.play('ZBite'); p.turnTo = Math.atan2(target.x - p.x, target.z - p.z); if ((p.bite = (p.bite ?? 0) + dt) > .9) { p.bite = -3; if (target === me) onBite(); else if (!target.bitten) target.hurt(WOUND.bite); } return; }
		if (target && d < SEES && walk(p, target.x, target.z, SHAMBLE, dt)) return p.play('ZWalk');
		if (Math.hypot(p.den[0] - p.x, p.den[1] - p.z) > 1 && walk(p, ...p.den, SHAMBLE * .7, dt)) return p.play('ZWalk');
		p.play('ZIdle');
	}

	/** The player's blow: whoever is hit is pushed back, and the noise brings the others */
	function hit(me, blow = BLOW) {
		/** nothing in the way, looked at every 25 cm */
		const clear = o => { const n = Math.ceil(Math.hypot(o.x - me.x, o.z - me.z) / .25); for (let i = 1; i < n; i++) if (world.blocked(me.x + (o.x - me.x) * i / n, me.z + (o.z - me.z) * i / n, me.y)) return false; return true; };
		const rouse = () => { for (const o of all) if (o.dead && o !== p && Math.hypot(o.x - me.x, o.z - me.z) < blow.noise) o.den = [me.x, me.z]; };
		const p = reached(me, all, clear, blow); if (!p) { if (blow.shot) rouse(); return null; }      // a miss is as loud
		const felled = strike(p, blow); walk(p, p.x * 2 - me.x, p.z * 2 - me.z, blow.push, 1); p.turnTo = Math.atan2(me.x - p.x, me.z - p.z);
		rouse();
		return {felled};
	}

	return {
		people: all, add, hit,
		/** @param me the player {x, y, z, fly}  @param onBite called when one of the dead gets the player */
		update(dt, me, onBite = () => {}) {
			const dead = all.filter(p => p.dead && !p.away && !p.felled), alive = all.filter(p => !p.dead && !p.turning && !p.away);
			for (const p of all) {
				p.group.visible = !p.away; if (p.bag) p.bag.visible = !p.away; if (p.away) continue;
				if (p.felled) { p.group.rotation.order = 'YXZ'; p.group.rotation.x += (-Math.PI / 2 - p.group.rotation.x) * Math.min(1, dt * 7); p.group.position.y = p.y + .12; continue; }      // flat on its back, and still
				if (p.stun > 0) { p.stun -= dt; p.play('ZIdle', {fade: .1}); p.group.position.set(p.x, p.y, p.z); p.mixer.update(dt); continue; }
				if (p.busy > 0) { p.busy -= dt; if (p.turning) p.state.uDead.value = Math.min(1, p.state.uDead.value + dt / 2); if (p.busy <= 0 && p.turning) { p.turning = false; p.den = [p.x, p.z]; p.die(); } }
				else if (p.dead) hunting(p, dt, alive, me, onBite); else living(p, dt, dead, me);
				p.y += (world.floor(p.x, p.z, p.y) - p.y) * Math.min(1, dt * 10); if (p.turnTo !== undefined) p.yaw += between(p.turnTo - p.yaw) * Math.min(1, dt * 6);
				p.group.position.set(p.x, p.y, p.z); p.group.rotation.y = p.yaw; p.mixer.update(dt);
				// eyes and head follow whoever is close
				const d = Math.hypot(me.x - p.x, me.z - p.z), to = between(Math.atan2(me.x - p.x, me.z - p.z) - p.yaw), want = d < (p.careful ? 6.5 : 3) && Math.abs(to) < 1.9 && !p.turning ? Math.max(-1, Math.min(1, to)) : 0;
				p.look += (want - p.look) * Math.min(1, dt * 4); p.bones.Head.rotateY(p.look);
				// the careful look at your hands, not at your face
				p.down = (p.down ?? 0) + ((p.careful && want && d < 3.5 ? .42 : 0) - (p.down ?? 0)) * Math.min(1, dt * 3); p.bones.Head.rotateX(p.down);
				if (p.bag) { p.group.updateMatrixWorld(true); p.bones[safe('Grip.R')].getWorldPosition(grip); p.bag.position.copy(grip); p.bag.position.y += .02; p.bag.rotation.y = p.yaw + Math.PI / 2; }
			}
		}
	};
}

/** Puts a wound on the skin nearest to `middle` on the side `out` points to */
function place(state, position, middle, along, out, kind) {
	const best = new THREE.Vector3(), v = new THREE.Vector3(), aim = middle.clone().addScaledVector(out.normalize(), .06); let d = Infinity;
	for (let i = 0; i < position.length; i += 3) { v.fromArray(position, i); const e = v.distanceToSquared(aim); if (e < d) { d = e; best.copy(v); } }
	state.uWound.value.set(best.x, best.y, best.z, kind); state.uArm.value.copy(along); state.uSide.value.copy(along).cross(out).normalize();
}

// what the right hand holds, only those the library has a model for. `grip`: the point of the file that sits in the fist
const SMALL = 'styles/modern/lowpoly/weapons/';
const HELD = {菜刀: {file: SMALL + 'cleaver.glb', grip: [0, .055, 0], face: 0, turn: -1.05, chop: .9}, 棍子: {file: SMALL + 'stick.glb', grip: [0, .11, 0], face: 0, turn: -1.05, chop: .9}, 手槍: {file: SMALL + 'pistol.glb', grip: [0, .048, -.018], face: Math.PI, turn: .08, chop: 0}, 球棒: {file: 'styles/modern/lowpoly/sports_gear/bat.glb', grip: [0, .06, 0], face: 0, turn: -1.05, chop: .9}, 步槍: {file: 'styles/taiwan/realistic/weapons/rifle_single_shot.glb', grip: [0, .141, -.02], face: Math.PI, turn: .08, chop: 0}};
const FIST = [0, -.02, -.1];

/** The player's hands, drawn after the street with their own depth so they never go into a wall */
export async function createHands({scene, url, loader}) {
	const stage = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, .02, 5), state = uniforms(0), arms = [];
	stage.environment = scene.environment; stage.environmentIntensity = .5; const sun = new THREE.DirectionalLight('#fff0d8', 2.6); sun.position.set(-.6, 1.5, .8); stage.add(sun, new THREE.HemisphereLight('#e4e8e8', '#8a806e', 1.6));
	const root = (await loader.loadAsync(url(CAST + 'hands_human.glb'))).scene, meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
	for (const side of [1, -1]) {
		const arm = new THREE.Group(), hand = root.clone(true); hand.scale.x *= side; arm.add(hand); stage.add(arm); arms.push({arm, side});
		hand.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material = paint(o.material.clone(), side < 0 ? state : uniforms(1), false); o.material.side = THREE.DoubleSide; } });
	}
	const weapons = {};
	for (const [name, w] of Object.entries(HELD)) {
		const holder = new THREE.Group(); holder.position.set(...FIST); holder.visible = false; arms[0].arm.add(holder); weapons[name] = {holder, turn: w.turn, chop: w.chop};
		// a model that does not come leaves the hand empty, the hands themselves stay
		new Promise(r => r(url(w.file))).then(u => loader.loadAsync(u)).then(g => { const turned = new THREE.Group(); turned.rotation.y = w.face; turned.add(g.scene); g.scene.position.set(...w.grip).negate(); g.scene.traverse(o => { o.frustumCulled = false; }); holder.add(turned); }).catch(e => console.warn(e.message));
	}
	let bob = 0, raise = 0, shown = 0, punch = 0;
	return {
		hold(name) { for (const [k, w] of Object.entries(weapons)) w.holder.visible = k === name; },
		stage, camera, state, raised: false,
		swing() { punch = 1; },
		hurt(kind) { place(state, meshes[0].geometry.attributes.position.array, new THREE.Vector3(0, 0, .06), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), kind); },
		/** @param speed metres per second  @param pitch looking down brings the hands up */
		update(dt, speed, pitch) {
			bob += speed * dt * 2.1; shown += (Math.min(1, speed / 3) - shown) * Math.min(1, dt * 8); raise += ((this.raised ? 1 : Math.max(0, Math.min(.5, -pitch - .25))) - raise) * Math.min(1, dt * 7);
			punch = Math.max(0, punch - dt * 3.2); const jab = Math.sin(punch * Math.PI), tall = camera.aspect < 1, wide = tall ? .115 : .215;
			for (const w of Object.values(weapons)) w.holder.rotation.x = w.turn - jab * w.chop;
			for (const {arm, side} of arms) {
				const swing = Math.sin(bob + (side > 0 ? 0 : Math.PI)) * shown;
				arm.position.set(side * (wide - raise * (tall ? .02 : .08)), -.235 + raise * .13 + Math.abs(Math.cos(bob)) * shown * .012 + Math.sin(bob * .12 + side) * .003, -.4 + swing * .05 - raise * .02 - jab * (side > 0 ? .2 : .08));
				arm.rotation.set(.32 + raise * .5 + swing * .1, side * (.12 + raise * .1), side * -(.2 - raise * .1));
			}
		},
		resize(aspect) { camera.aspect = aspect; camera.fov = aspect < 1 ? 62 : 52; camera.updateProjectionMatrix(); }
	};
}

function blob() {
	const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d'), g = q.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(20,20,24,1)'); g.addColorStop(.45, 'rgba(20,20,24,.6)'); g.addColorStop(1, 'rgba(20,20,24,0)');
	q.fillStyle = g; q.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
