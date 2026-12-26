import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import SystemManager from "~/app/SystemManager";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import type {SkyUniforms} from "~/app/three/parts";
import {isPhone} from "~/app/three/engineChoice";
import type {Outdoor} from "~/app/three/outdoor";
import {LightKeys, Tuning} from "~/lib/game/tuning";

/** Meters between the sun of the shadows and the camera */
const SunDistance = 1000;

/** How much of partmoor's light from all around is left, per height of the sun (issue #296: after sunset it has to get dark, not only blue) */
const AllAround: Record<number, number> = {[-3]: 0.7, [-8]: 0.42, [-14]: 0.36};
/** Moonlight, dimmer than partmoor's: it still shows where one walks and who stands there */
const Moon = [0.25, 0.34, 0.54];

/** Sun, sky, the light in the shadows and the air: partmoor's `outdoor`, told what time it is */
export default class MapLight {
	public readonly sun: any = new THREE.DirectionalLight();
	/** Not in the scene, `fill` lights that. Sky and ground in two colors, for what is drawn apart from the town (hands) */
	public readonly skyLight: any = new THREE.HemisphereLight();
	/** 0 clear sky, 1 overcast. There is no weather yet: `?cloud=1` in the address */
	public clouds: number = 0;
	private readonly renderer: any;
	private readonly outdoor: any;
	private readonly toSun: any = new THREE.Vector3();
	private readonly toMoon: any = new THREE.Vector3();
	private groundHeight: number = NaN;
	/** Of the sun, nearest first */
	public getShadows: () => any[] = () => [];
	private quality: number = 0;
	private hasCorners: boolean = true;
	private hasGlare: boolean = true;

	private readonly finish: any;

	public constructor(renderer: any, scene: any, camera: any, {createOutdoorLight, OUTDOOR_KEYS}: Outdoor) {
		this.outdoor = createOutdoorLight(THREE, TSL, {
			sun: this.sun,
			moon: Moon.map(v => v * Tuning.light.moon),
			keys: OUTDOOR_KEYS.map((key: {el: number; fill: number[]}) => {
				const over = LightKeys.find(k => k.el === key.el);
				const merged = {...key, ...(over ?? {})};
				return {...merged, fill: (merged.fill ?? key.fill).map((v: number) => v * (AllAround[key.el] ?? 1))};
			})
		});
		scene.add(this.sun, this.sun.target, this.outdoor.fill);
		scene.backgroundNode = this.outdoor.skyNode;
		scene.fogNode = this.outdoor.airNode;
		this.outdoor.filmColor(renderer);
		// The night sky would show its steps
		renderer.dithering = true;
		this.renderer = renderer;
		this.finish = this.outdoor.finish({renderer, scene, camera, ao, bloom, shadows: () => this.getShadows()});
		this.clouds = THREE.MathUtils.clamp(Number(new URLSearchParams(location.search).get('cloud')) || 0, 0, 1);
	}

	/** For what mirrors the sky: `fill` has only the light that comes from everywhere */
	public get sky(): SkyUniforms {
		return this.outdoor.uniforms;
	}

	/** Dark corners and light thrown back by sunlit ground; glare and beams while the sun is low. A phone leaves them all out */
	public listenToSettings(systemManager: SystemManager): void {
		const {settings} = systemManager.getSystem(SettingsSystem);

		settings.onChange('ssao', ({statusValue}) => {
			this.hasCorners = statusValue === 'on';
			this.setQuality(this.quality);
		}, true);
		settings.onChange('bloom', ({statusValue}) => {
			this.hasGlare = statusValue === 'on';
			this.setQuality(this.quality);
		}, true);
	}

	/** @param index 0 is the best picture, 3 the lightest (PictureQuality.ts), which draws straight to the screen */
	public setQuality(index: number): void {
		const corners = this.hasCorners && !isPhone();
		const glare = this.hasGlare && !isPhone();

		this.quality = index;
		this.finish.set({contact: corners && index < 3, bounce: corners && index < 2, glare: glare && index < 2, beams: glare && index < 2});
	}

	/** What the town is drawn into on its way to the screen, null when it goes straight there */
	public get target(): any {
		return this.finish.on.contact ? this.finish.target : null;
	}

	/** Instead of `renderer.render(scene, camera)` */
	public draw(): void {
		this.finish.render();
	}

	/** @param position of the camera in the scene */
	public update(systemManager: SystemManager, position: any): void {
		const {sunDirection, moonDirection} = systemManager.getSystem(MapTimeSystem);
		const {x, z} = systemManager.getSystem(SceneSystem).objects.camera.position;
		const height = systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true) ?? 0;

		// The mist lies on the land around: a step over a ledge does not move it
		this.groundHeight = Number.isNaN(this.groundHeight) ? height : THREE.MathUtils.lerp(this.groundHeight, height, 0.02);

		const moment = this.outdoor.apply({
			toSun: this.toSun.set(-sunDirection.x, -sunDirection.y, -sunDirection.z),
			toMoon: this.toMoon.set(-moonDirection.x, -moonDirection.y, -moonDirection.z),
			ground: this.groundHeight,
			clouds: this.clouds,
			mist: Tuning.light.mist
		});

		// the usual values of the moment, times what the config asks for
		this.outdoor.uniforms.air.value *= Tuning.light.haze;
		this.renderer.toneMappingExposure *= Tuning.light.exposure;
		this.sun.intensity *= Tuning.light.sun;
		if (this.outdoor.fill) this.outdoor.fill.intensity = (this.outdoor.fill.intensity ?? 1) * Tuning.light.fill;

		this.sun.target.position.copy(position);
		this.sun.position.copy(position).addScaledVector(this.outdoor.toLight, SunDistance);

		const strongest = Math.max(...moment.horizon, ...moment.ground, 1e-4);
		const [r, g, b] = [0, 1, 2].map(i => (moment.horizon[i] + moment.zenith[i]) / 2);

		this.skyLight.intensity = strongest * Math.PI;
		this.skyLight.color.setRGB(r, g, b).multiplyScalar(1 / strongest).add(this.spread(moment.fill, strongest));
		this.skyLight.groundColor.setRGB(moment.ground[0], moment.ground[1], moment.ground[2]).multiplyScalar(1 / strongest)
			.add(this.spread(moment.fill, strongest));
	}

	private spread(fill: number[], strongest: number): any {
		return new THREE.Color().setRGB(fill[0], fill[1], fill[2]).multiplyScalar(1 / strongest / Math.PI);
	}
}
