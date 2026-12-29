// The chosen person, full length, on the page where one chooses (#292): the same body, picture, bones and shader as
// in the game, in a small picture of its own. Loaded only when that page is opened.

import * as THREE from 'three/webgpu';
import createPeople from "~/app/three/people";
import Cast from "~/app/world/people/Cast";
import {HeroBody, loadHeroBody, loadMotions, loadPeopleFiles} from "~/app/world/people/PeopleLoader";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import {Who} from "../../lib/game/who";
import {Tuning} from "../../lib/game/tuning";
import {FramePace, isPaced, PhoneRate} from "../framePace";

/** Up and down, degrees: narrow, so that the person is not stretched */
const Fov = 24;
/** What has to fit, metres: the tallest person with room over the head and under the feet, and their arms */
const Height = 2.02;
const Width = 0.95;
const Middle = 0.9;

export interface Body {
	/** cm */
	height: number;
	/** -1 thin to 1 heavy */
	weight: number;
}

export interface Preview {
	/** Resolves once this person stands there; a later call wins */
	show(who: Who): Promise<Body | null>;
	/** Walks round them, radians */
	turn(angle: number): void;
	dispose(): void;
}

export default async function createPreview(canvas: HTMLCanvasElement): Promise<Preview> {
	// WebGL2, apart from the game's WebGPU device: on the live site nobody showed here (#292), and one person needs no more
	const renderer = new THREE.WebGPURenderer({canvas, antialias: true, alpha: true, forceWebGL: true});

	await renderer.init();
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.setClearColor(0x000000, 0);

	const [{picture}, motions] = await Promise.all([loadPeopleFiles(), loadMotions()]);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(Fov, 1, 0.1, 50);
	// a dim tin room: warm light from the door, a cold one from behind
	const sky = new THREE.HemisphereLight(0xcfd8ea, 0x55443a, 3.2);
	const key = new THREE.DirectionalLight(0xffe0bd, 4.4);
	const rim = new THREE.DirectionalLight(0x8fb4ff, 2);

	scene.add(sky, key, rim);

	let part: ThreePart = null;
	let cast: Cast = null;
	let holder: any = null;
	let hero: HeroBody = null;
	const who0 = {};
	let angle = 0.25;
	let asked = 0;
	let last = 0;
	let frame = 0;
	let gone = false;
	const pace = new FramePace();

	const clear = (): void => {
		if (holder) {
			scene.remove(holder);
			holder.traverse((object: any) => {
				object.geometry?.dispose();
				object.material?.userData.images?.forEach((image: any) => image.dispose());
				object.material?.dispose();
			});
			holder = null;
		}
	};

	const draw = (time: number): void => {
		if (gone) {
			return;
		}

		frame = requestAnimationFrame(draw);

		const {clientWidth: width, clientHeight: height} = canvas;

		if (!width || !height || !part || isPaced && !pace.take(time, PhoneRate)) {
			return;
		}

		const ratio = Math.min(window.devicePixelRatio, 2);

		if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
			renderer.setPixelRatio(ratio);
			renderer.setSize(width, height, false);
		}

		const seconds = Math.min(0.1, last ? (time - last) / 1000 : 0);
		last = time;
		camera.aspect = width / height;
		camera.updateProjectionMatrix();

		const half = Math.tan(THREE.MathUtils.degToRad(Fov / 2));
		const distance = Math.max(Height / 2 / half, Width / 2 / half / camera.aspect);

		camera.position.set(Math.sin(angle) * distance, Middle + 0.25, Math.cos(angle) * distance);
		camera.lookAt(0, Middle, 0);
		camera.updateMatrixWorld();
		// the lights walk round with the one who looks
		key.position.set(Math.sin(angle + 0.7) * 3, 2.6, Math.cos(angle + 0.7) * 3);
		rim.position.set(Math.sin(angle - 2.4) * 3, 2, Math.cos(angle - 2.4) * 3);

		// moved and sized by config.json (#427): the feet stay where they are when only the size changes
		const {personX, personY, personSize} = Tuning.choose;

		if (personX || personY || personSize !== 1) {
			camera.clearViewOffset();
			camera.zoom = 1;
			camera.updateProjectionMatrix();

			const feet = (1 - new THREE.Vector3(0, 0, 0).project(camera).y) / 2;
			const down = (0.5 + (feet - 0.5) * personSize) - feet + personY / 100;

			camera.zoom = personSize;
			camera.setViewOffset(width, height, -personX / 100 * width, down * height, width, height);
		}

		cast.begin();
		cast.putPlayer(who0, hero, 0, {x: 0, y: 0, z: 0, turn: 0, scale: 1});
		cast.update(seconds, camera.position);
		part.update(seconds);
		renderer.render(scene, camera);
	};

	frame = requestAnimationFrame(draw);

	return {
		show: async (who): Promise<Body | null> => {
			const turn = ++asked;
			const next = await loadHeroBody(who);

			if (turn !== asked || gone) {
				return null;
			}

			clear();
			hero = next;
			cast = new Cast({models: [], picture, motions}, picture, picture, () => 0);
			holder = new THREE.Group();
			scene.add(holder);

			const shown = cast;
			part = createPeople({
				world: holder,
				camera,
				// one person and nothing else: no lower quality to fall to, no other work to make room for
				quality: {onChange: (): void => {}},
				warmup: {prepare: (): Promise<void> => Promise.resolve()},
				systemManager: {getSystem: () => ({cast: shown})}
			} as unknown as ThreeContext);

			return {height: Math.round((next.height ?? (next.tall ?? 1) * 1.7) * 100), weight: next.weight ?? 0};
		},
		turn: (by): void => {
			angle += by;
		},
		dispose: (): void => {
			gone = true;
			cancelAnimationFrame(frame);
			clear();
			renderer.dispose();
		}
	};
}
