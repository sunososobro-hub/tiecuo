import * as THREE from 'three/webgpu';
import {attribute, uniform, vec3} from 'three/tsl';
import parseGLB from "~/app/objects/models/parseGLB";
import type {GLBGeometry} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import UISystem from "~/app/systems/UISystem";
import {getPanel, engaged} from "~/app/three/rite";
import playSound from "~/app/three/playSounds";
import {buildModel, fetchReserved, joinPlain, lanternLight} from "~/app/three/sceneryModels";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getHour, isOut} from "~/lib/scenery/folk";
import {IslandRise, IslandScale, isIslandShown, toIsland, toMap} from "~/lib/scenery/island";
import {getCues, getLine, getPuppet, PuppetShow, ShowFile} from "~/lib/scenery/shows";

// What goes on by itself on the island (#1194): the glove puppets of the temple yard play at their hours, colored lamps swing over the
// small stage of the big room, and by night the beam of the lighthouse sweeps over the sea. Who says what: src/resources/reserved/town/shows.json; the moves: lib/scenery/shows.ts

/** From the middle of the town, as the town itself does. Meters */
const AskWithin = 2700;
const RetryAfter = 30;
/** The puppets are as long as a hand: nobody sees them farther away */
const StageWithin = 70;
/** Of the curtain that is left at the sides when it is open */
const Gathered = 0.14;
/** A puppet turns this far to whom it looks at, and stays to be read from the front. Radians */
const Turned = 0.55;
/** The show is at night, and nothing but the stage's own lamps falls on them */
const Footlight = 0.3;
/** The joints over the ground of a puppet, and how far beside its middle those of its arms are */
const [Neck, Shoulder, ShoulderAside] = [0.72, 0.54, 0.18];
const Strength = 0.2;
/** Of a cone of light, and how wide it is where it begins. Meters */
const ConeSides = 12;
const Lantern = 0.12;
/** The lamps over the small stage are seen from so far, swing so far to both sides, and so fast */
const SpotsWithin = 40;
const [Swing, SwingBeat] = [0.28, 1.3];
const SpotStrength = 0.1;

interface Puppet {
	group: any;
	body: any;
	head: any;
	arms: [any, any];
	face: number;
}

/** The nodes of a puppet whose names begin with one of these, around a joint of their own */
async function buildPart(glb: GLBGeometry, name: string, joint: number[]): Promise<any> {
	const model = await buildModel(joinPlain({...glb, parts: glb.parts.filter(({node}) => node?.startsWith(name))}));
	const holder = new THREE.Group();

	model.children.forEach((mesh: any) => {
		mesh.castShadow = false;
		mesh.material.emissiveNode = attribute('color', 'vec3').mul(Footlight);
	});
	model.position.set(-joint[0], -joint[1], -joint[2]);
	holder.position.set(joint[0], joint[1], joint[2]);
	holder.add(model);
	return holder;
}

async function buildPuppet({slot, lift}: PuppetShow['cast'][string]): Promise<Puppet> {
	const glb = await ModelLibrary.loadModel(slot);
	const [torso, head, left, right] = await Promise.all([
		buildPart(glb, 'body', [0, 0, 0]), buildPart(glb, 'head', [0, Neck + lift, 0]),
		buildPart(glb, 'armL', [-ShoulderAside, Shoulder + lift, 0]), buildPart(glb, 'armR', [ShoulderAside, Shoulder + lift, 0])
	]);
	const body = new THREE.Group();
	const group = new THREE.Group();

	body.add(torso, head, left, right);
	body.position.y = -lift;
	group.add(body);
	return {group, body, head, arms: [left, right], face: 1};
}

/** Cones of light, brightest where they begin. `turns`: each one turned so far about the upright axis; 0 shines to the south, or `down` */
function buildCones({long, wide, color}: Pick<ShowFile['beam'], 'long' | 'wide' | 'color'>, strength: any, turns: number[], down: boolean = false): any {
	const geometry = new THREE.BufferGeometry();
	const positions: number[] = [];
	const shares: number[] = [];
	const indices: number[] = [];

	turns.forEach(turn => {
		const first = positions.length / 3;

		for (let i = 0; i <= ConeSides; i++) {
			const angle = i / ConeSides * Math.PI * 2;

			for (const [radius, away, share] of [[Lantern, 0, 1], [wide / 2, long, 0]]) {
				const [side, up] = [Math.cos(angle) * radius, Math.sin(angle) * radius];

				positions.push(...down ? [side, -away, up] : [side * Math.cos(turn) + away * Math.sin(turn), up, away * Math.cos(turn) - side * Math.sin(turn)]);
				shares.push(share);
			}

			if (i < ConeSides) {
				const at = first + i * 2;

				indices.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
			}
		}
	});
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('share', new THREE.Float32BufferAttribute(shares, 1));
	geometry.setIndex(indices);

	const material = new THREE.MeshBasicNodeMaterial();

	material.transparent = true;
	material.depthWrite = false;
	material.side = THREE.DoubleSide;
	material.blending = THREE.AdditiveBlending;
	material.fog = false;
	material.colorNode = vec3(...color as [number, number, number]);
	material.opacityNode = attribute('share', 'float').pow(1.6).mul(0.9).add(0.1).mul(strength);

	const mesh = new THREE.Mesh(geometry, material);

	mesh.frustumCulled = false;
	return mesh;
}

export default function createIslandShows(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const {systemManager} = context;
	const origin = toMap(0, 0);
	const ground = new THREE.Group();
	const stage = new THREE.Group();
	const curtains: any[] = [];
	const puppets: Record<string, Puppet> = {};
	const light = uniform(0);
	const spots: any[] = [];
	let file: ShowFile = null;
	let beam: any = null;
	let state: 'gone' | 'loading' | 'there' = 'gone';
	let wait = 0;
	let open = 0;
	let last: number = null;
	let said: unknown = null;

	ground.position.set(origin.x, 0, origin.z);
	ground.rotation.y = -Math.PI / 2;
	ground.scale.set(IslandScale, IslandRise, IslandScale);
	ground.add(stage);

	const load = async (): Promise<void> => {
		const shows: ShowFile = JSON.parse(new TextDecoder().decode(await fetchReserved('town', 'shows.json')));
		const {at: [x, y, z], turn, cast, curtain} = shows.puppets;
		const glb = parseGLB(await fetchReserved('town', 'night_things.glb'));
		const things = await buildModel(glb);

		stage.position.set(x, y, z);
		stage.rotation.y = turn;

		for (const [side, name] of [[-1, 'curtainL'], [1, 'curtainR']] as [number, string][]) {
			const mesh = things.children[glb.parts.findIndex(({node}) => node === name)];

			mesh.castShadow = false;
			mesh.position.set(side * curtain.side, curtain.y, curtain.z);
			curtains.push(mesh);
			stage.add(mesh);
		}

		for (const [name, one] of Object.entries(cast)) {
			puppets[name] = await buildPuppet(one);
			stage.add(puppets[name].group);
		}

		beam = buildCones(shows.beam, light, [0, Math.PI]);
		beam.position.set(shows.beam.at[0], shows.beam.at[1], shows.beam.at[2]);
		ground.add(beam);

		for (const {at, color} of shows.spots.lamps) {
			const spot = buildCones({...shows.spots, color}, uniform(SpotStrength), [0], true);

			spot.position.set(at[0], at[1], at[2]);
			spots.push(spot);
			ground.add(spot);
		}

		await context.warmup.prepare(ground);
		context.world.add(ground);
		file = shows;
		state = 'there';
	};

	const play = (show: PuppetShow, away: number, deltaTime: number): void => {
		const {seconds, curtain, lane: [board, front], near} = show;
		// the same moment for everybody who stands before it
		const time = Date.now() / 1000 % seconds;
		const share = open * open * (3 - 2 * open);

		curtains.forEach(mesh => mesh.scale.x = 1 - (1 - Gathered) * share);
		open = Math.min(1, open + deltaTime / curtain.seconds);

		for (const [name, puppet] of Object.entries(puppets)) {
			const pose = getPuppet(show, name, time);

			puppet.group.visible = pose.isSeen;
			puppet.face += (pose.face - puppet.face) * Math.min(1, deltaTime * 6);
			puppet.group.position.set(pose.x, board + pose.y, front);
			puppet.group.rotation.y = puppet.face * Turned;
			puppet.body.rotation.set(pose.nod, 0, pose.roll);
			puppet.head.rotation.z = pose.head;
			puppet.arms.forEach((arm, i) => arm.rotation.x = pose.arms[i]);
		}

		const line = getLine(show, time);

		if (away < near && !engaged.by && !getPanel().isOpen && !getPanel().isReading && line && line !== said) {
			said = line;
			getPanel().say(line[2], show.cast[line[1]].name);
		}

		if (last !== null && away < near * 2) {
			const controls = systemManager.getSystem(ControlsSystem);
			const loud = Math.min(1, near / Math.max(4, away) / 2);

			getCues(show, last, time).slice(-3).forEach(name => playSound(controls, {...show.sounds[name], volume: show.sounds[name].volume * loud}));
		}

		last = time;
	};

	const update = (deltaTime: number): void => {
		const controls = systemManager.getSystem(ControlsSystem);
		const person = controls.personPosition;
		const me = toIsland(person.x, person.z);
		const isNear = Math.hypot(me.x, me.z) < AskWithin;

		wait -= deltaTime;

		if (state === 'gone' && isNear && wait <= 0) {
			state = 'loading';
			load().catch(e => {
				console.error('No show on the island', e);
				state = 'gone';
				wait = RetryAfter;
				stage.clear();
				ground.clear();
				ground.add(stage);
				curtains.length = spots.length = 0;
			});
		}

		if (state !== 'there') {
			return;
		}

		ground.visible = isNear && context.mapShare < 1;

		const {puppets: show, beam: {at, turns, seen}} = file;
		const away = Math.hypot(me.x - show.at[0], me.z - show.at[2]);
		const hour = getHour(systemManager.getSystem(UISystem).mapTime);
		const isOn = isOut(show, hour);

		stage.visible = away < StageWithin;

		if (isOn && stage.visible) {
			play(show, away, deltaTime);
		} else {
			open = isOn ? open : 0;
			last = null;
			curtains.forEach(mesh => mesh.scale.x = 1);
			Object.values(puppets).forEach(({group}) => group.visible = false);
		}

		beam.visible = lanternLight.value > 0.03 && Math.hypot(me.x - at[0], me.z - at[2]) < seen;
		light.value = lanternLight.value * Strength;
		beam.rotation.y = Date.now() / 1000 * turns % 1 * Math.PI * 2;

		const areSpotsOn = isOut(file.spots, hour) && Math.hypot(me.x - file.spots.lamps[0].at[0], me.z - file.spots.lamps[0].at[2]) < SpotsWithin;

		spots.forEach((spot, i) => {
			const seconds = performance.now() / 1000;

			spot.visible = areSpotsOn;
			spot.rotation.set(Math.cos(seconds * 0.9 + i * 2.1) * Swing, 0, Math.sin(seconds * SwingBeat + i * 2.1) * Swing);
		});
	};

	return {update};
}
