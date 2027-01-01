import * as THREE from 'three/webgpu';
import ControlsSystem from "~/app/systems/ControlsSystem";
import RideSystem from "~/app/systems/RideSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import ResourceLoader from "~/app/world/ResourceLoader";
import loadCarModel, {CarLevel} from "~/app/world/street/carModels";
import TrainLine from "~/app/world/train/TrainLine";
import type {TrainHandle} from "~/app/world/train/TrainHandle";
import type {Mover, Ride} from "~/app/controls/FreeControlsNavigator";
import type {VehicleSpec} from "~/app/vehicles/drive";
import MathUtils from "~/lib/math/MathUtils";
import {getAskedStart, LineData, TrainConfig, TrainSegment} from "~/lib/scenery/train";
import createTracks from "~/app/three/train/tracks";
import createSurface from "~/app/three/train/surfaces";
import {Alignment} from "~/lib/scenery/trainGround";
import {layWall} from "~/lib/scenery/trainTracks";
import {findFrame, getStationFrames, layFaces} from "~/lib/scenery/trainStations";
import createFittings from "~/app/three/train/fittings";
import TrainSegments, {findChunk, getSpeedLimit, unpackShape} from "~/lib/scenery/trainSegments";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {FootThickness, RoadThickness} from "~/app/three/deckSizes";

// The scenery train on the map (#1163): the track, stations and viaducts of src/resources/train/ set on this game's land,
// the stand-in cars, and the ride. Where things are is world/train/TrainLine

/** Meters round the camera whose pieces of the line are drawn */
const Within = 900;
/** Meters round the camera within which a segment is fetched, and beyond which it is let go */
const Load = 1200;
const Drop = 2000;
/** Seconds of the train's speed its nose may not go onto track that has not come, and the meters at least */
const Margin = {seconds: 4, meters: 30};
/** Seconds between two looks at the land that is still unknown */
const Every = 1;
/** Meters ahead of the train whose map has to be there, or it goes slowly */
const Ahead = 250;
const SlowSpeed = 5;

export interface Piece {
	mesh: any;
	/** Meters from the camera within which it is drawn, when not as far as its chunk */
	within?: number;
	/** Meters from the chunk's origin, y above the rail; and d of each vertex */
	shape: Float32Array;
	along: Float32Array;
}

/** Of a piece that has no heights yet */
const NoSphere = {center: {x: 0, z: 0}, radius: 0};

interface Chunk {
	from: number;
	group: any;
	x: number;
	z: number;
	pieces: Piece[];
	version: number;
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
	const response = await fetch(url);

	if (!response.ok) {
		throw new Error(`${url}: ${response.status}`);
	}

	return response.arrayBuffer();
}

async function fetchRows(file: string): Promise<Int16Array> {
	const packed = await fetchBytes(`./train/${file}`);
	// some servers unpack on the way
	const bytes = new Uint8Array(packed);
	const data = bytes[0] === 0x1f && bytes[1] === 0x8b ?
		await new Response(new Blob([bytes]).stream().pipeThrough(new (window as any).DecompressionStream('gzip'))).arrayBuffer() :
		packed;

	return new Int16Array(data);
}

function createMaterial({texture, color, opacity}: LineData['materials'][number]): any {
	const material = new THREE.MeshStandardNodeMaterial({color, roughness: 0.9, side: THREE.DoubleSide});

	if (opacity !== undefined) {
		material.transparent = true;
		material.opacity = opacity;
		material.depthWrite = false;
	}

	if (texture) {
		const map = new THREE.Texture(ResourceLoader.get(texture) as any);
		map.colorSpace = THREE.SRGBColorSpace;
		map.wrapS = map.wrapT = THREE.RepeatWrapping;
		map.anisotropy = 4;
		map.needsUpdate = true;
		material.map = map;
		ResourceLoader.request(texture);
		ResourceLoader.onImageLoad(texture, image => {
			map.dispose();
			map.image = image;
			map.needsUpdate = true;
		});
	}

	return material;
}

/** Pictures laid on by the side a triangle faces most, `tile` meters to one */
function layPictures(shape: Float32Array, tile: number): Float32Array {
	const uv = new Float32Array(shape.length / 3 * 2);
	const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

	for (let i = 0; i + 9 <= shape.length; i += 9) {
		a.fromArray(shape, i);
		b.fromArray(shape, i + 3).sub(a);
		c.fromArray(shape, i + 6).sub(a);
		const n = b.cross(c);
		const [u, v] = Math.abs(n.y) > Math.max(Math.abs(n.x), Math.abs(n.z)) ? [0, 2] : Math.abs(n.x) > Math.abs(n.z) ? [2, 1] : [0, 1];

		for (let k = 0; k < 3; k++) {
			uv[i / 9 * 6 + k * 2] = shape[i + k * 3 + u] / tile;
			uv[i / 9 * 6 + k * 2 + 1] = shape[i + k * 3 + v] / tile;
		}
	}

	return uv;
}

async function loadCar(name: string, length: number): Promise<any> {
	// the far copy comes with the game, for when the library cannot be reached
	const glb = await loadCarModel(name, CarLevel.Near).catch(() => loadCarModel(name, CarLevel.Far));
	const geometry = new THREE.BufferGeometry();
	const image = glb.parts.find(part => part.image)?.image;
	let map: any = null;

	for (const [key, array, size] of [['position', glb.position, 3], ['normal', glb.normal, 3], ['color', glb.color, 3], ['uv', glb.uv, 2]] as const) {
		geometry.setAttribute(key, new THREE.BufferAttribute(array, size));
	}

	geometry.setIndex(new THREE.BufferAttribute(glb.indices, 1));
	geometry.computeBoundingBox();
	const box = geometry.boundingBox;
	// whatever the model is long, the car is as long as `rail` has it
	geometry.scale(1, 1, length / (box.max.z - box.min.z));
	geometry.computeBoundingSphere();

	if (image) {
		map = new THREE.Texture(await createImageBitmap(new Blob([image.bytes as BlobPart], {type: image.type})));
		map.colorSpace = THREE.SRGBColorSpace;
		map.flipY = false;
		map.needsUpdate = true;
	}

	return new THREE.Mesh(geometry, new THREE.MeshLambertNodeMaterial({map, vertexColors: true}));
}

export default async function createLine(context: ThreeContext): Promise<ThreePart> {
	const {systemManager} = context;
	// only the path, the stations and what there is: the shapes come by segments
	const line: LineData = JSON.parse(new TextDecoder().decode(await fetchBytes('./train/line.json')));
	const settings = TrainConfig;
	const asked = getAskedStart(location.search);
	const train = new TrainLine(THREE, line, settings, asked?.name);
	const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
	const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);
	const toMap = (x: number, z: number): {x: number; z: number} => ({x: origin.x + x * scale, z: origin.y + z * scale});
	const toLine = (x: number, z: number): {x: number; z: number} => ({x: (x - origin.x) / scale, z: (z - origin.y) / scale});

	const looks = line.materials.map(look => look.surface ?
		createSurface(look.surface, look.color) : {material: createMaterial(look), request: (): void => undefined});
	const tracks = createTracks();
	const alignment = new Alignment(line.path, 30);
	const frames = getStationFrames(line);
	const fittings = createFittings(context.world, line, settings, train, toMap, scale);

	/** Where the picture of a material lies on a piece of a chunk */
	const layPiece = ({key, lay, tile = 1}: LineData['materials'][number], shape: Float32Array, {x: north, z: east, from}: TrainSegment['chunks'][number]): Float32Array =>
		key === 'parapet' ? layWall(shape, (x, z) => alignment.find(north + x, east + z)?.d ?? 0) :
			lay ? layFaces(shape, north, east, lay, tile, findFrame(frames, from + 100)) : layPictures(shape, tile);

	const makeChunks = (segment: TrainSegment, rows: Int16Array): Chunk[] => segment.chunks.map(chunk => {
		const group = new THREE.Group();
		const at = toMap(chunk.x, chunk.z);
		group.position.set(at.x, 0, at.z);
		group.scale.setScalar(scale);
		group.visible = false;
		const pieces: Piece[] = chunk.groups.map(([key, first, count]) => {
			const {shape, along} = unpackShape(rows, first, count, segment.base);
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute('position', new THREE.BufferAttribute(shape.slice(), 3));
			geometry.setAttribute('uv', new THREE.BufferAttribute(layPiece(line.materials[key], shape, chunk), 2));
			looks[key].request();

			return {mesh: new THREE.Mesh(geometry, looks[key].material), shape, along};
		});

		pieces.push(...tracks(chunk.tracks.map(run => ({run, ...unpackShape(rows, run[1], run[2], segment.base)}))));
		pieces.forEach(piece => group.add(piece.mesh));
		context.world.add(group);

		return {from: chunk.from, group, x: at.x, z: at.z, pieces, version: 0};
	});

	const dropChunks = (chunks: Chunk[]): void => {
		for (const {group, pieces} of chunks) {
			context.world.remove(group);
			pieces.forEach(({mesh}) => mesh.geometry.dispose());
		}
	};

	const segments = new TrainSegments(line.segments, fetchRows, makeChunks, dropChunks, Load, Drop);

	// the dark inside the mouths of the tunnels; not lit, and from inside one looks straight through it
	const shadeMaterial = new THREE.MeshBasicNodeMaterial({color: '#060606'});
	const shades = train.getShades().map(({mouth}) => {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
		const mesh = new THREE.Mesh(geometry, shadeMaterial);
		mesh.position.set(origin.x, 0, origin.y);
		mesh.scale.setScalar(scale);
		mesh.visible = false;
		context.world.add(mesh);

		return {mesh, mouth};
	});
	let shaded = 0;

	const placeShades = (): void => {
		if (shaded !== train.version) {
			train.getShades().forEach(({corners}, i) => {
				const {geometry} = shades[i].mesh;
				geometry.attributes.position.array.set(corners);
				geometry.attributes.position.needsUpdate = true;
				geometry.computeBoundingSphere();
			});
			shaded = train.version;
		}

		// only where the frame they stand in is drawn
		for (const {mesh, mouth} of shades) {
			mesh.visible = isTrackThere(mouth);
		}
	};

	/** Is the track at d meters along the line drawn, or is there nothing to draw there */
	const isTrackThere = (d: number): boolean => {
		const {segment, chunk} = findChunk(line, d);
		const made = segments.get(segment);

		return !!made && (!chunk || made.some(c => c.from === chunk.from && c.version > 0));
	};

	const settle = (chunk: Chunk): void => {
		for (const {mesh, shape, along} of chunk.pieces) {
			const {position} = mesh.geometry.attributes;

			for (let i = 0; i < along.length; i++) {
				position.array[i * 3 + 1] = shape[i * 3 + 1] + train.base(along[i]);
			}

			position.needsUpdate = true;

			if (mesh.isMesh) {
				mesh.geometry.computeVertexNormals();
			}

			mesh.geometry.computeBoundingSphere();
		}

		chunk.version = train.version;
	};

	// the ride does not wait for the cars' look
	const cars: any[] = [];
	loadCar(settings.car, settings.length).then(first => {
		for (let i = 0; i < settings.cars; i++) {
			const car = i ? first.clone() : first;
			car.scale.setScalar(scale);
			car.visible = false;
			context.world.add(car);
			cars.push(car);
		}
	}).catch(error => console.error('train car:', error));

	const placeCars = (): void => {
		cars.forEach((car, i) => {
			const at = train.placeCar(i);
			const map = toMap(at.x, at.z);
			car.position.set(map.x, at.y * scale, map.z);
			car.rotation.set(at.pitch, at.heading, 0, 'YXZ');
		});
	};

	const rules: VehicleSpec = {
		length: train.length, width: settings.width, maxSpeed: settings.maxSpeed, reverseSpeed: 25 / 3.6,
		acceleration: settings.acceleration, braking: settings.braking, drag: settings.drag, turnRadius: 100, grip: 10, lean: 0,
		// just ahead of the nose: the window seat is stage 2
		eye: {left: 0, up: 2.6, forward: train.length / 2 + 0.3},
		chase: {back: train.length / 2 + 9, up: 4.5}
	} as VehicleSpec;
	const inTunnel: VehicleSpec['chase'] = {back: train.length / 2 + 3, up: 3};
	const state = {x: 0, z: 0, heading: 0, speed: 0, steer: 0, lean: 0, run: 0};
	let isAboard = false;
	let isHeldBack = false;
	// `?train=<station>`: its platform may stand high over the street one arrives in
	let arrival = asked && line.stations.find(s => s.name === asked.name);

	const follow = (): void => {
		const pose = train.pose;
		const map = toMap(pose.x, pose.z);
		state.run += Math.abs(map.x - state.x) / scale + Math.abs(map.z - state.z) / scale;
		Object.assign(state, {x: map.x, z: map.z, heading: pose.heading, speed: train.state.speed});
		rules.chase = train.isInTunnel ? inTunnel : {back: train.length / 2 + 9, up: 4.5};
	};

	const floor = (x: number, z: number, feet: number): number | null => {
		const at = toLine(x, z);
		const top = train.floor(at.x, at.z, feet / scale);

		return top === null ? null : top * scale;
	};
	const mover: Mover = {
		move: ({x, z}): {x: number; z: number; feet: number} | null => {
			// once, as soon as the land there is known: up onto the platform begun at
			if (!arrival || !train.isKnown(arrival.distance - 20, arrival.distance + 20)) {
				return null;
			}

			arrival = null;
			const top = floor(x, z, Infinity);

			return top === null ? null : {x, z, feet: top};
		},
		floor,
		// a station under the ground: the feet go below the land, and no farther than the platform does
		isSunk: (x, z): boolean => {
			const at = toLine(x, z);

			return train.isUnderground(at.x, at.z);
		},
		blocks: (x, z, feet): boolean => {
			const {x: nowX, z: nowZ} = systemManager.getSystem(ControlsSystem).personPosition;

			return mover.isSunk(nowX, nowZ) && floor(x, z, feet) === null;
		}
	};

	/** How fast the train may go the way it goes, or would go */
	const getLimit = (throttle: number): number => {
		const {speed, distance} = train.state;
		const way = Math.abs(speed) > 0.1 ? Math.sign(speed) : Math.sign(throttle) || 1;
		const front = way > 0 ? distance : distance - train.length;
		const next = front + way * Math.max(Margin.meters, Math.abs(speed) * Margin.seconds);
		const ahead = train.line.path.find(p => p[0] >= front + way * Ahead) ?? train.line.path[way > 0 ? train.line.path.length - 1 : 0];
		const map = toMap(ahead[1], ahead[2]);
		const isAheadThere = isTrackThere(front + way * Ahead) &&
			systemManager.getSystem(ControlsSystem).collision.isLoaded(map.x, map.z);

		return getSpeedLimit(isTrackThere(next), isAheadThere, settings.maxSpeed, SlowSpeed);
	};

	const ride: Ride = {
		state, spec: rules, scale, depth: (): number => 0,
		move: (input, seconds): void => {
			// no faster than the map and the track come: braked down to a walk while what lies ahead is not there, and
			// stopped before track that is not drawn
			const limit = getLimit(input.throttle);
			isHeldBack = limit === 0;

			if (isHeldBack) {
				train.stop();
				follow();
				return;
			}

			const tooFast = Math.abs(train.state.speed) > limit;
			train.step(tooFast ? 0 : input.throttle, tooFast || input.handbrake, seconds);
			follow();
		},
		height: (): number => train.pose.y * scale,
		exitFloor: (x, z): number | null => floor(x, z, train.pose.y * scale)
	};

	const handle: TrainHandle = {
		board: (x, z, y): Ride | null => {
			const at = toLine(x, z);

			if (y === null || !train.isBeside(at.x, at.z, y / scale)) {
				return null;
			}

			follow();
			isAboard = true;

			return ride;
		},
		get canLeave(): boolean {
			return Math.abs(train.state.speed) < 0.5 && train.canGetOut;
		},
		exit: (): {x: number; z: number} | null => {
			const {collision} = systemManager.getSystem(ControlsSystem);
			const y = train.pose.y * scale;
			const spot = train.exitSpot((x, z) => {
				const map = toMap(x, z);
				const pushed = collision.push(map.x, map.z, y, 0.4 * scale);

				return !collision.isDeep(map.x, map.z) && Math.hypot(pushed.x - map.x, pushed.z - map.z) < 0.01;
			});

			if (!spot) {
				return null;
			}

			train.stop();
			isAboard = false;

			return toMap(spot.x, spot.z);
		},
		get words(): string {
			const hint = window.matchMedia('(pointer: coarse)').matches ? '油門＝開，煞車＝停、再按倒車' : 'W 開・S 煞車、倒車・空白煞車';
			const station = train.station;

			return `${isHeldBack ? '軌道載入中　' : ''}${station ? station + '　' : ''}${Math.round(Math.abs(train.state.speed) * 3.6)} km/h　${hint}`;
		}
	};

	let dug = 0;
	let shape: string = null;

	// the ground gives way (cuttings before the tunnel, nothing growing on the track); anew only where that changed
	const dig = (): void => {
		const made = train.getGroundCut(origin, scale);
		dug = train.version;

		if (made.shape === shape) {
			return;
		}

		const {heights} = context;

		shape = made.shape;
		heights.setCut(made.cut);
		// the feet go by the finest squares
		systemManager.getSystem(TerrainSystem).terrainHeightProvider.lid = (x, z): number => made.cut.top(x, z, heights.cellSizes[0]);
	};

	let wait = 0;
	let drawn = 0;

	const {steepest, steepestFoot} = settings.over;

	// bridges of the map across the line go over it (three/bridges.ts); their sizes are said there
	context.underpass = {
		version: (): number => train.version,
		road: train.getUnderpass(origin, scale, RoadThickness, steepest),
		foot: train.getUnderpass(origin, scale, FootThickness, steepestFoot)
	};

	systemManager.getSystem(RideSystem).train = handle;
	follow();

	return {
		update(deltaTime: number): void {
			const controls = systemManager.getSystem(ControlsSystem);
			const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;

			wait -= deltaTime;

			if (wait <= 0) {
				wait = Every;
				train.refresh((x, z) => {
					const map = toMap(x, z);
					const height = heights.getLandHeight(map.x, map.z, true);

					return height === null ? null : height / scale;
				});

				if (dug !== train.version) {
					dig();
				}
			}

			if (controls.walkState === 'walking') {
				controls.setMover(mover);
			}

			isAboard = isAboard && controls.ride === ride;

			const camera = controls.personPosition;
			const here = toLine(camera.x, camera.z);
			segments.update(here.x, here.z, deltaTime);
			let isSettled = false;

			for (const chunk of segments.all.flat()) {
				const isNear = Math.hypot(chunk.x - camera.x, chunk.z - camera.z) < Within * scale;

				// one piece a frame
				if (isNear && chunk.version !== train.version && !isSettled) {
					settle(chunk);
					isSettled = true;
					drawn++;
				}

				chunk.group.visible = isNear && chunk.version > 0;

				for (const {mesh, within} of chunk.pieces) {
					if (within) {
						const {center, radius} = mesh.geometry.boundingSphere ?? NoSphere;
						mesh.visible = Math.hypot(
							chunk.x + center.x * scale - camera.x, chunk.z + center.z * scale - camera.z
						) < (within + radius) * scale;
					}
				}
			}

			placeShades();
			fittings.update(here, isTrackThere, deltaTime);
			placeCars();
			cars.forEach(car => car.visible = drawn > 0);
		}
	};
}
