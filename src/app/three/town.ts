import * as THREE from 'three/webgpu';
import {attribute, positionView, texture, uv, vec3} from 'three/tsl';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import UISystem from "~/app/systems/UISystem";
import Config from "~/app/Config";
import addTownGround, {buildWalls} from "~/app/controls/townGround";
import {buildModel, fetchReserved, joinPlain, lanternLight, mergePlaced} from "~/app/three/sceneryModels";
import {placeIslandGround} from "~/app/three/islandGround";
import createIslandPlants, {getReplaced, IslandPlants, isPlant} from "~/app/three/islandPlants";
import shareNear from "~/app/three/nearProps";
import buildTownWater from "~/app/three/townWater";
import {buildClouds, townMist} from "~/app/three/townMist";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {IslandRise, IslandScale, isIslandShown, toIsland, toMap} from "~/lib/scenery/island";
import config from "~/resources/config.json";
import {getHour, isOut} from "~/lib/scenery/folk";
import {Area, AreaNames, getDistance, getMistAt, isBuilt, isWithin, readWood, setPaving, Timed} from "~/lib/scenery/town";

// The town of the island (#1194): each area is loaded when somebody comes near, its small things only from close by, and let go
// of far away. In the scenery mode only. What stands where is in src/resources/reserved/town

/** Meters from the box of an area */
const LoadWithin = 600;
const LoadNearWithin = 150;
/** From the middle of the town: what stands in it is asked for. The whole island: the great figures up in the cliffs are seen from its far end */
const AskWithin = 2700;
/** Above the sea: whoever is higher up than this over an area is away from it, as if he had walked. Meters */
const TownTop = 60;
/** Shown a little longer than that, so that it does not come and go */
const ShowNearWithin = 90;
const LetGo = 1.3;
/** Of things seen from close by: a finer model stands for those nearest to the eye (`scenery.finer` of config.json) */
const {within: FinerWithin, models: Finer} = config.scenery.finer as {within: number; models: Record<string, string>};
/** Seconds before a file that did not come is asked for again */
const RetryAfter = 30;

/** Meters from the eye: what hangs closer over the street is left out. The camera behind somebody under a lantern saw nothing else */
const LanternClear = 1.1;
/** Of its own color what a lantern gives off at night */
const LanternGlow = 0.95;
/** The sun sinks below the horizon: they come on over the next four degrees, as the street lamps do */
const Dusk = 0.07;

/** The map: x to the north, z to the east; the island: x to the east, z to the south */
const Turn = -Math.PI / 2;

/** The same model with its pictures laid as its file says: repeated, moved */
function layPictures(glb: GLBGeometry): GLBGeometry {
	const uv = glb.uv.slice();

	for (const {start, count, uvTransform} of glb.parts) {
		if (!uvTransform) {
			continue;
		}

		const [u, v, wide, tall] = uvTransform;

		for (const index of new Set(glb.indices.subarray(start, start + count))) {
			uv[index * 2] = glb.uv[index * 2] * wide + u;
			uv[index * 2 + 1] = glb.uv[index * 2 + 1] * tall + v;
		}
	}

	return {...glb, uv};
}

/** The model of a thing without the nodes which are not drawn (`leftOut`, a pattern for their names), its pictures laid */
async function loadThing(slot: string, leftOut?: string): Promise<GLBGeometry> {
	const whole = await ModelLibrary.loadModel(slot);
	const pattern = leftOut && new RegExp(leftOut);

	return layPictures({...whole, parts: whole.parts.filter(({node}) => !pattern || !pattern.test(node ?? ''))});
}

/** How the files want some of their pictures. `model.children` is in the order of `glb.parts` */
function dress(model: any, glb: GLBGeometry): any {
	model.children.forEach((mesh: any, part: number) => {
		const {material} = mesh;
		const {isNearest, material: look} = glb.parts[part];

		// a picture of a few plain colors side by side: smoothed and shrunk they would run into each other
		if (isNearest && material.map) {
			material.map.magFilter = material.map.minFilter = THREE.NearestFilter;
			material.map.generateMipmaps = false;
		}

		// stains, moss and fallen plaster lie on the wall behind them
		if (look.isBlended) {
			material.transparent = true;
			material.depthWrite = false;
			material.opacity = look.color[3];
		}

		mesh.castShadow = false;
	});

	return model;
}

/** All things of one kind, drawn at once */
async function buildProps(slot: string, places: number[][], leftOut?: string): Promise<any> {
	const glb = joinPlain(await loadThing(slot, leftOut));
	const model = dress(await buildModel(glb), glb);
	const group = new THREE.Group();
	const place = new THREE.Object3D();

	for (const {geometry, material} of model.children) {
		if (/Lantern$/.test(slot)) {
			const color = attribute('color', 'vec3').mul(material.map ? texture(material.map, uv()).rgb : vec3(1));

			material.maskNode = positionView.length().greaterThan(LanternClear);
			material.emissiveNode = color.mul(lanternLight).mul(LanternGlow);
		}

		const mesh = new THREE.InstancedMesh(geometry, material, places.length);

		places.forEach(([x, y, z, turn, scale, wide = scale, deep = wide], i) => {
			place.position.set(x, y, z);
			place.rotation.y = turn;
			place.scale.set(wide, scale, deep);
			place.updateMatrix();
			mesh.setMatrixAt(i, place.matrix);
		});
		mesh.computeBoundingSphere();
		mesh.receiveShadow = true;
		group.add(mesh);
	}

	return group;
}

/** The things of an area which are as big as a house, as one model */
async function buildBig(area: Area): Promise<any> {
	const things = await Promise.all((area.big ?? []).map(async slot => ({
		glb: await loadThing(slot, getReplaced(slot) ?? area.leaveOut?.[slot]), places: area.props[slot]
	})));

	if (!things.length) {
		return new THREE.Group();
	}

	const glb = joinPlain(mergePlaced(things));

	return dress(await buildModel(glb), glb);
}

/** So many trees of a kind are drawn at once. More stand in several groves, and those behind somebody cost nothing */
const MostInGrove = 400;

/** Its trees: those seen from afar, or those which are not (`low`) */
async function buildWood(area: Area, low: boolean): Promise<any> {
	const places = readWood(area, await fetchReserved('town', area.wood.file));
	const group = new THREE.Group();

	const groves = await Promise.all(Object.entries(places).filter(([slot]) => !!area.wood.low?.includes(slot) === low && !isPlant(slot)).flatMap(([slot, own]) => {
		const number = Math.ceil(own.length / MostInGrove);
		const size = Math.ceil(own.length / number);

		own.sort(([, , a], [, , b]) => a - b);
		return Array.from({length: number}, (_, i) => buildProps(slot, own.slice(i * size, (i + 1) * size)));
	}));

	groves.forEach(grove => group.add(grove));
	return group;
}

/** Whose walls are up. Without them nothing inside is shown: it would hang in the air */
export const standing: Set<string> = new Set();

interface Piece {
	group: any;
	state: 'gone' | 'loading' | 'there';
	wait: number;
	load: () => Promise<any[]>;
}

function dispose(group: any): void {
	group.traverse((object: any) => {
		object.geometry?.dispose();
		object.material?.map?.dispose();
		object.material?.dispose();
		object.dispose?.();
	});
	group.clear();
}

/** What of an area comes and goes with the hour: seen or not, and in the way or not. @returns what is called for each picture */
function createTimed(context: ThreeContext, area: Area, timed: Timed, piece: Piece): (isNear: boolean, hour: number) => boolean {
	const walls = timed.solids && buildWalls({box: area.box, solids: timed.solids}, Config.TileSize);

	return (isNear, hour) => {
		const isThere = isOut(timed, hour);
		const controls = context.systemManager.getSystem(ControlsSystem);
		const solids = controls.collision?.solids;

		piece.group.visible = isThere;

		if (walls && solids && solids.includes(walls) !== (isThere && isNear)) {
			if (!isThere || !isNear) {
				solids.splice(solids.indexOf(walls), 1);
				return isThere;
			}

			const at = toIsland(controls.personPosition.x, controls.personPosition.z);

			solids.push(walls);

			if (timed.room && isWithin(timed.room, at.x, at.z)) {
				const out = toMap(timed.out[0], timed.out[1]);

				controls.nudgeTo(out.x, out.z);
			}
		}

		return isThere;
	};
}

function createArea(context: ThreeContext, name: string, area: Area, plants: IslandPlants): (x: number, z: number, height: number, deltaTime: number) => void {
	const origin = toMap(0, 0);
	const far: Piece = {
		group: new THREE.Group(), state: 'gone', wait: 0,
		load: async () => Promise.all([
			...area.files.far ? [buildModel(await plants.clear(name, 'far', parseGLB(await fetchReserved('town', area.files.far))), true)] : [], buildBig(area),
			...area.wood ? [buildWood(area, false)] : [],
			...area.clouds ? [buildClouds(context, area.clouds, IslandScale)] : [],
			...area.water ? [buildTownWater(context, area.water, IslandScale)] : []
		])
	};
	let finer: ReturnType<typeof shareNear>[] = [];
	const near: Piece = {
		group: new THREE.Group(), state: 'gone', wait: 0,
		load: async () => {
			// an area of things of the library alone has no file of its own
			const small = area.files.near ? await buildModel(await plants.clear(name, 'near', parseGLB(await fetchReserved('town', area.files.near))), true) : new THREE.Group();
			const own = Object.entries(area.props).filter(([slot]) => !area.big?.includes(slot) && !isPlant(slot));
			const props = await Promise.all(own.map(([slot, places]) => buildProps(slot, places, area.leaveOut?.[slot])));
			const close = own.map(([slot], i) => ({slot: Finer[slot], coarse: props[i], places: own[i][1]})).filter(({slot}) => slot);
			const fine = await Promise.all(close.map(({slot, places}) => buildProps(slot, places)));

			finer = close.map(({coarse, places}, i) => shareNear(fine[i], coarse, places, FinerWithin));

			// their shadows are too small for what they cost
			small.children.forEach((mesh: any) => mesh.castShadow = false);
			return [small, ...props, ...fine, ...area.wood?.low ? [await buildWood(area, true)] : []];
		}
	};
	const timed = (area.timed ?? []).map(one => {
		const piece: Piece = {
			group: new THREE.Group(), state: 'gone', wait: 0, load: async () => {
				const model = await buildModel(parseGLB(await fetchReserved('town', one.file)), true);

				model.children.forEach((mesh: any) => mesh.castShadow = false);
				return [model];
			}
		};

		return {piece, update: createTimed(context, area, one, piece)};
	});
	let hasGround = false;
	let hasPaving = false;
	let pavingWait = 0;

	for (const {group} of [far, near, ...timed.map(({piece}) => piece)]) {
		group.position.set(origin.x, 0, origin.z);
		group.rotation.y = Turn;
		group.scale.set(IslandScale, IslandRise, IslandScale);
	}

	const clearGround = (): void => context.heights.addClearing((x, z, room) => {
		const at = toIsland(x, z);

		return isBuilt(area, at.x, at.z, room);
	});

	const keep = (piece: Piece, distance: number, within: number, deltaTime: number): void => {
		piece.wait = Math.max(0, piece.wait - deltaTime);

		if (piece.state === 'there' && distance > within * LetGo) {
			context.world.remove(piece.group);
			dispose(piece.group);
			piece.state = 'gone';
		}

		if (piece.state !== 'gone' || distance > within || piece.wait > 0) {
			return;
		}

		piece.state = 'loading';
		piece.load().then(async made => {
			made.forEach(part => piece.group.add(part));
			await context.warmup.prepare(piece.group);
			context.world.add(piece.group);
			piece.state = 'there';
		}).catch(e => {
			console.error('Could not load a part of the town', e);
			dispose(piece.group);
			piece.state = 'gone';
			piece.wait = RetryAfter;
		});
	};

	return (x, z, height, deltaTime) => {
		townMist.share = Math.max(townMist.share, getMistAt(area, x, z, height));

		const distance = Math.hypot(getDistance(area, x, z), Math.max(0, height - (area.top ?? TownTop)));
		const isShown = context.mapShare < 1;

		keep(far, distance, area.seen ?? LoadWithin, deltaTime);

		if (far.state === 'there') {
			standing.add(name);
			keep(near, distance, LoadNearWithin, deltaTime);
		} else {
			standing.delete(name);
		}

		const hour = getHour(context.systemManager.getSystem(UISystem).mapTime);

		for (const {piece, update} of timed) {
			const isThere = update(distance < LoadNearWithin, hour);

			// at its hour; then it stays until one goes away, as the rest does
			if (far.state === 'there' && (isThere || piece.state === 'there')) {
				keep(piece, distance, LoadNearWithin, deltaTime);
			}

			piece.group.visible &&= isShown;
		}

		plants.keep(name, area, far.state === 'there');
		far.group.visible = isShown;
		near.group.visible = isShown && distance < ShowNearWithin;

		if (near.group.visible && near.state === 'there') {
			finer.forEach(share => share(x, height, z));
		}

		const collision = context.systemManager.getSystem(ControlsSystem).collision;

		if (!hasGround && collision && distance < LoadWithin) {
			hasGround = true;
			addTownGround(collision, area, Config.TileSize);

			if (!area.paved) {
				clearGround();
			}
		}

		pavingWait = Math.max(0, pavingWait - deltaTime);

		// asked for on its own: one walks on it also before the walls have come
		if (area.paved && !hasPaving && pavingWait === 0 && distance < LoadWithin) {
			hasPaving = true;
			fetchReserved('town', area.paved.file).then(file => {
				setPaving(area, file);
				clearGround();
			}).catch(e => {
				console.error('Could not load the paving of the town', e);
				hasPaving = false;
				pavingWait = RetryAfter;
			});
		}
	};
}

export default function createTown(context: ThreeContext): ThreePart {
	if (!isIslandShown()) {
		return {};
	}

	const areas: ReturnType<typeof createArea>[] = [];
	const plants = createIslandPlants(context);
	const waiting = new Map(AreaNames.map(name => [name, 0]));

	return {
		update(deltaTime: number): void {
			placeIslandGround(context.pivot);
			// the sun's way, so less than 0 is down from above
			lanternLight.value = THREE.MathUtils.clamp(context.systemManager.getSystem(MapTimeSystem).sunDirection.y / Dusk, 0, 1);

			const camera = context.systemManager.getSystem(SceneSystem).objects.camera.position;
			const {x, z} = toIsland(camera.x, camera.z);

			if (Math.hypot(x, z) < AskWithin) {
				for (const [name, wait] of waiting) {
					if (wait > 0) {
						waiting.set(name, wait - deltaTime);
						continue;
					}

					waiting.delete(name);
					fetchReserved('town', `${name}.json`).then(file => {
						areas.push(createArea(context, name, JSON.parse(new TextDecoder().decode(file)), plants));
					}).catch(e => {
						console.error('Could not load what stands in the town', e);
						waiting.set(name, RetryAfter);
					});
				}
			}

			townMist.share = 0;
			areas.forEach(update => update(x, z, camera.y / IslandRise, deltaTime));
			plants.update(deltaTime);
		}
	};
}
