import * as THREE from 'three/webgpu';
import {Fn, float, interleavedGradientNoise, mix, screenCoordinate, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4, viewportSharedTexture} from 'three/tsl';
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import {BodycamMotion, isZombieView, lensAmount, stepExposure} from "~/app/three/bodycamMotion";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import {setBodycamMic} from "../../street/sounds";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** How strongly the lens bends, how far red and blue part (of the picture), how dark the rim gets */
const Bend = 0.32;
const Fringe = 0.014;
const Shade = 0.93;
/** Grain in the dark, and how much the camera's own sharpening adds (#403) */
const Grain = 0.09;
const Sharpen = 0.3;
/** Looks along the way of a turn, for the motion blur */
const BlurSteps = 8;
/** Eyes above the feet, to tell from the eyes whether there is a roof overhead */
const EyeHeight = 1.6;

interface LensUniforms {
	/** How far the camera on the chest is off, of half the picture's diagonal */
	offset: any;
	/** Radians */
	roll: any;
	/** How far the picture moves while the shutter is open, of the picture: right and down */
	smear: any;
	/** How bright the camera takes it: 1 once it has got used to the light */
	gain: any;
	seed: any;
	/** How much of the lens is on (#409): 1 through a zombie's eyes, 0 through a living person's */
	lens: any;
}

/** The picture as a body camera sees it (#401, #403): fisheye, colour fringes, dark corners, shake and grain, over the town and the hands */
function createLens({offset, roll, smear, gain, seed, lens}: LensUniforms): any {
	const material = new THREE.NodeMaterial();

	material.depthTest = false;
	material.depthWrite = false;
	material.fragmentNode = Fn(() => {
		// from the middle of the picture, 1 long in the corners whatever the shape of the window
		const half = screenSize.mul(0.5), diagonal = half.length();
		const place = screenUV.sub(0.5).mul(screenSize).div(diagonal).toVar();
		const far = place.dot(place).toVar();
		// The middle grows and the rim is squeezed: straight lines bow outwards, the corners look past the picture.
		// The middle of the two nearer edges stays put, so the hands at the bottom are not cut off
		const near = half.x.min(half.y).div(diagonal);
		const bent = place.mul(far.mul(Bend).mul(lens).add(1).div(near.mul(near).mul(Bend).mul(lens).add(1))).toVar();
		const toPicture = diagonal.div(screenSize);
		const turned = vec2(
			bent.x.mul(roll.cos()).sub(bent.y.mul(roll.sin())),
			bent.x.mul(roll.sin()).add(bent.y.mul(roll.cos()))
		).add(offset);
		const at = turned.mul(toPicture).add(0.5).toVar();
		const apart = bent.mul(far.mul(Fringe).mul(lens)).mul(toPicture).toVar();
		const town = viewportSharedTexture(at);
		const sharp = vec3(viewportSharedTexture(at.add(apart)).r, town.g, viewportSharedTexture(at.sub(apart)).b).toVar();
		const pixel = vec2(1, 1).div(screenSize);
		const around = viewportSharedTexture(at.add(pixel)).rgb.add(viewportSharedTexture(at.sub(pixel)).rgb).mul(0.5);
		sharp.addAssign(sharp.sub(around).mul(Sharpen));
		// what the shutter sees during a turn, as many looks along the way; the noise hides that they are few
		const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seed)).toVar();
		const trail = vec3(0).toVar();

		for (let i = 0; i < BlurSteps; i++) {
			const along = jitter.add(i).div(BlurSteps).sub(0.5);

			trail.addAssign(viewportSharedTexture(at.add(smear.mul(along)).clamp(0.001, 0.999)).rgb);
		}

		// less than a pixel or two is no blur: the sharp picture stays
		const blur = smoothstep(float(0.7), float(3), smear.mul(screenSize).length());
		const rgb = mix(sharp, trail.div(BlurSteps), blur).max(0).mul(gain).toVar();
		const dark = rgb.dot(vec3(0.3, 0.6, 0.1)).min(1).oneMinus();
		const noise = screenCoordinate.xy.add(seed).dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().sub(0.5);
		rgb.addAssign(noise.mul(dark.mul(dark).mul(dark).mul(Grain)));
		// nothing is out there: black instead of the edge drawn out
		const outside = at.sub(0.5).abs().sub(0.5).max(vec2(0, 0));
		const inside = smoothstep(float(0), float(0.02), outside.x.max(outside.y)).oneMinus();
		const light = smoothstep(float(0.5), float(1), place.length()).mul(Shade).mul(lens).oneMinus();

		return vec4(rgb.max(0).mul(light).mul(inside), 1);
	})();

	return material;
}

/** The time in the corner, as the camera writes it into its recording: on top of the picture, not bent with it */
function createStamp(): HTMLElement {
	const stamp = document.createElement('div');

	stamp.style.cssText = 'position:fixed;top:34%;right:12px;z-index:1;pointer-events:none;' +
		'font:12px/1.4 monospace;color:#fff;text-align:right;white-space:pre;text-shadow:0 0 3px #000;';
	stamp.className = 'walk-stamp';
	stamp.hidden = true;
	document.body.appendChild(stamp);

	return stamp;
}

function getStampText(now: Date): string {
	const two = (n: number): string => String(n).padStart(2, '0');

	return `● REC\n${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ` +
		`${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
}

/** Only through one's own eyes on foot; the settings can switch it off */
export default function createBodycam(context: ThreeContext): ThreePart {
	const uniforms: LensUniforms = {
		offset: uniform(new THREE.Vector2()),
		roll: uniform(0),
		smear: uniform(new THREE.Vector2()),
		gain: uniform(1),
		seed: uniform(0),
		lens: uniform(0)
	};
	// #409: the fisheye lens, the REC stamp and the camera mic are the zombie's; a living person keeps
	// only the realistic parts (#403: shake, exposure, grain). `?zombie` shows the zombie picture for now.
	const isZombie = typeof location !== 'undefined' && isZombieView(location.search);
	const quad = new THREE.QuadMesh(createLens(uniforms));
	const motion = new BodycamMotion();
	const forward = new THREE.Vector3();
	const stamp = createStamp();
	let isWanted = true;
	let isBroken = false;
	let wasIndoors: boolean = null;

	context.systemManager.getSystem(SettingsSystem).settings.onChange('bodycam', ({statusValue}) => {
		isWanted = statusValue === 'on';
	}, true);

	return {
		update(deltaTime: number): void {
			const controls = context.systemManager.getSystem(ControlsSystem);
			const isOn = isWanted && controls.isFirstPerson && !isBroken;

			uniforms.lens.value = lensAmount(isZombie);
			setBodycamMic(isOn && isZombie);
			stamp.hidden = !(isOn && isZombie);

			if (!isOn) {
				motion.reset();
				wasIndoors = null;
				uniforms.gain.value = 1;

				return;
			}

			if (isZombie) {
				const text = getStampText(new Date());

				if (stamp.textContent !== text) {
					stamp.textContent = text;
				}
			}

			const {x, y, z} = controls.personPosition;
			const flash = context.systemManager.getSystem(HandsSystem).flash;

			context.camera.getWorldDirection(forward);
			motion.update(deltaTime, x, z, Math.atan2(forward.z, forward.x), flash !== null, Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
			uniforms.offset.value.set(motion.x, motion.y);
			uniforms.roll.value = motion.roll;

			const high = 2 * Math.tan(THREE.MathUtils.degToRad(context.camera.fov) / 2);

			uniforms.smear.value.set(motion.smear / (high * context.camera.aspect), -motion.smearUp / high);
			uniforms.seed.value = (uniforms.seed.value + 17) % 997;

			const isIndoors = controls.collision.isIndoors(x, z, y - EyeHeight);
			// the sun's height: by night there is little to get used to
			const daylight = -context.systemManager.getSystem(MapTimeSystem).sunDirection.y;

			uniforms.gain.value = stepExposure(uniforms.gain.value, wasIndoors, isIndoors, daylight, deltaTime);
			wasIndoors = isIndoors;
		},

		draw(): void {
			if (isBroken || !isWanted || !context.systemManager.getSystem(ControlsSystem).isFirstPerson) {
				return;
			}

			// the town is already drawn under this quad: if the lens shader ever fails to compile or
			// render, drop the lens for good and keep the plain picture instead of a white screen
			try {
				quad.render(context.renderer);
			} catch {
				isBroken = true;
				stamp.hidden = true;
				setBodycamMic(false);
			}
		}
	};
}
