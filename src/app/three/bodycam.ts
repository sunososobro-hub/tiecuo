import * as THREE from 'three/webgpu';
import {Fn, float, interleavedGradientNoise, mix, screenCoordinate, screenSize, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4} from 'three/tsl';
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import {BodycamMotion, getEyePitch, isZombieView, stepExposure, ViewPicture, ViewStyles} from "~/app/three/bodycamMotion";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import {setBodycamMic} from "../../street/sounds";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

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
}

/**
 * The picture as a body camera sees it (#401, #403): fisheye, colour fringes, dark corners, shake and grain, over the town and the hands.
 * @param drawn the finished picture, a texture of its own: never what is being drawn into, a phone's graphics card tears that (#566)
 */
function createLens(drawn: any, {bend, fringe, shade, grain, sharpen}: ViewPicture, {offset, roll, smear, gain, seed}: LensUniforms): any {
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
		const bent = place.mul(far.mul(bend).add(1).div(near.mul(near).mul(bend).add(1))).toVar();
		const toPicture = diagonal.div(screenSize);
		const turned = vec2(
			bent.x.mul(roll.cos()).sub(bent.y.mul(roll.sin())),
			bent.x.mul(roll.sin()).add(bent.y.mul(roll.cos()))
		).add(offset);
		const at = turned.mul(toPicture).add(0.5).toVar();
		const apart = bent.mul(far.mul(fringe)).mul(toPicture).toVar();
		const town = texture(drawn, at);
		const sharp = vec3(texture(drawn, at.add(apart)).r, town.g, texture(drawn, at.sub(apart)).b).toVar();
		const pixel = vec2(1, 1).div(screenSize);
		const around = texture(drawn, at.add(pixel)).rgb.add(texture(drawn, at.sub(pixel)).rgb).mul(0.5);
		sharp.addAssign(sharp.sub(around).mul(sharpen));
		// what the shutter sees during a turn, as many looks along the way; the noise hides that they are few
		const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seed)).toVar();
		const trail = vec3(0).toVar();

		for (let i = 0; i < BlurSteps; i++) {
			const along = jitter.add(i).div(BlurSteps).sub(0.5);

			trail.addAssign(texture(drawn, at.add(smear.mul(along)).clamp(0.001, 0.999)).rgb);
		}

		// less than a pixel or two is no blur: the sharp picture stays
		const blur = smoothstep(float(0.7), float(3), smear.mul(screenSize).length());
		const rgb = mix(sharp, trail.div(BlurSteps), blur).max(0).mul(gain).toVar();
		const dark = rgb.dot(vec3(0.3, 0.6, 0.1)).min(1).oneMinus();
		const noise = screenCoordinate.xy.add(seed).dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().sub(0.5);
		rgb.addAssign(noise.mul(dark.mul(dark).mul(dark).mul(grain)));
		// nothing is out there: black instead of the edge drawn out
		const outside = at.sub(0.5).abs().sub(0.5).max(vec2(0, 0));
		const inside = smoothstep(float(0), float(0.02), outside.x.max(outside.y)).oneMinus();
		const light = smoothstep(float(0.5), float(1), place.length()).mul(shade).oneMinus();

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

/** The picture on its way through the lens: the town and the hands are drawn into a texture, that goes to the screen */
class LensPass {
	public readonly uniforms: LensUniforms = {
		offset: uniform(new THREE.Vector2()),
		roll: uniform(0),
		smear: uniform(new THREE.Vector2()),
		gain: uniform(1),
		seed: uniform(0)
	};
	private readonly target: any;
	private readonly quad: any;
	private readonly size: any = new THREE.Vector2();
	private isCatching = false;

	public constructor(private readonly renderer: any, private readonly picture: ViewPicture) {
		const depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);

		// the same as the screen has, or every shader would be built again for the lens
		if (renderer.stencil) {
			depthTexture.format = THREE.DepthStencilFormat;
		}

		this.target = new THREE.RenderTarget(1, 1, {
			type: THREE.HalfFloatType, samples: renderer.samples, stencilBuffer: renderer.stencil, depthTexture
		});
		this.quad = new THREE.QuadMesh(createLens(this.target.texture, picture, this.uniforms));
	}

	/** From here to `draw` everything goes into the texture */
	public catch(motion: BodycamMotion, fov: number, aspect: number): void {
		const {offset, roll, smear, seed} = this.uniforms;
		const high = 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2);

		offset.value.set(motion.x, motion.y);
		roll.value = motion.roll;
		smear.value.set(motion.smear / (high * aspect), -motion.smearUp / high).multiplyScalar(this.picture.blur);
		seed.value = (seed.value + 17) % 997;

		this.renderer.getDrawingBufferSize(this.size);
		this.target.setSize(this.size.x, this.size.y);
		this.renderer.setRenderTarget(this.target);
		this.isCatching = true;
	}

	public draw(): void {
		if (this.isCatching) {
			this.isCatching = false;
			this.renderer.setRenderTarget(null);
			this.quad.render(this.renderer);
		}
	}
}

/** Only through one's own eyes on foot; the settings can switch it off */
export default function createBodycam(context: ThreeContext): ThreePart {
	// #409: the fisheye lens, the REC stamp and the camera mic are the zombie's. `?zombie` shows the zombie picture for now.
	// #566: a living person has no pass over the picture at all: the eyes themselves move, and the exposure is the renderer's
	const isZombie = typeof location !== 'undefined' && isZombieView(location.search);
	const style = isZombie ? ViewStyles.zombie : ViewStyles.living;
	const lens = style.picture && new LensPass(context.renderer, style.picture);
	const motion = new BodycamMotion(style.motion);
	const forward = new THREE.Vector3();
	const stamp = createStamp();
	let isWanted = true;
	let isBroken = false;
	let gain = 1;
	let wasIndoors: boolean = null;

	context.systemManager.getSystem(SettingsSystem).settings.onChange('bodycam', ({statusValue}) => {
		isWanted = statusValue === 'on';
	}, true);

	return {
		update(deltaTime: number): void {
			const {camera, renderer} = context;
			const controls = context.systemManager.getSystem(ControlsSystem);
			const isOn = isWanted && controls.isFirstPerson && !isBroken;

			setBodycamMic(isOn && isZombie);
			stamp.hidden = !(isOn && isZombie);

			if (!isOn) {
				motion.reset();
				wasIndoors = null;
				gain = 1;

				return;
			}

			if (isZombie) {
				const text = getStampText(new Date());

				if (stamp.textContent !== text) {
					stamp.textContent = text;
				}
			}

			const {x, y, z} = controls.personPosition;
			const {flash, isLiftingView} = context.systemManager.getSystem(HandsSystem);
			// a burst lifts the eyes themselves (#571); pushed here too, eleven times a second, the picture would stay off the aim
			const isShot = flash !== null && !isLiftingView;

			camera.getWorldDirection(forward);
			motion.update(deltaTime, x, z, Math.atan2(forward.z, forward.x), isShot, Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));

			const isIndoors = controls.collision.isIndoors(x, z, y - EyeHeight);
			// the sun's height: by night there is little to get used to
			const daylight = -context.systemManager.getSystem(MapTimeSystem).sunDirection.y;

			gain = stepExposure(gain, wasIndoors, isIndoors, daylight, deltaTime);
			wasIndoors = isIndoors;

			if (lens) {
				lens.uniforms.gain.value = gain;
				lens.catch(motion, camera.fov, camera.aspect);
			} else {
				// both are set anew before every frame (updateCamera, light.ts)
				renderer.toneMappingExposure *= gain;
				camera.rotateX(getEyePitch(motion.y, camera.fov, camera.aspect));
				camera.updateMatrixWorld();
			}
		},

		draw(): void {
			// if the lens shader ever fails to compile or render, drop the lens for good
			// and keep the plain picture instead of a white screen
			try {
				lens?.draw();
			} catch {
				isBroken = true;
				stamp.hidden = true;
				setBodycamMic(false);
			}
		}
	};
}
