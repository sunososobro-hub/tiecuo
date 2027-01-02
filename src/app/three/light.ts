import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import SystemManager from "~/app/SystemManager";
import {isIslandShown} from "~/lib/scenery/island";
import {ScenerySky} from "~/lib/scenery/start";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import type {SkyUniforms} from "~/app/three/parts";
import {isPhone} from "~/app/three/engineChoice";
import type {Outdoor} from "~/app/three/outdoor";
import createLightTable, {LightTable} from "~/app/three/lightTable";
import {createFilm} from "~/app/three/film";
import {LightKeys, Sky, Tuning} from "~/lib/game/tuning";

import withNightDepth from "~/app/three/nightDepth";
import {withTownMist} from "~/app/three/townMist";
import weather from "~/app/world/weather/Weather";
/** Meters between the sun of the shadows and the camera */
const SunDistance = 1000;

/** Sun, sky, the light in the shadows and the air: partmoor's `outdoor`, told what time it is */
export default class MapLight {
	public readonly sun: any = new THREE.DirectionalLight();
	/** Not in the scene, `fill` lights that. Sky and ground in two colors, for what is drawn apart from the town (hands) */
	public readonly skyLight: any = new THREE.HemisphereLight();
	/** 0 clear sky, 1 overcast, null the usual day: a white overcast sky, the ground and the shadows as bright as before it (#473, #484), the night as it was. `?cloud=1` in the address, `?cloud=0` is the blue sky. Rain brings clouds of its own on top (#1298) */
	public clouds: number = null;
	private readonly renderer: any;
	private readonly outdoor: any;
	private readonly table: LightTable;
	/** The numbers `table` was made with: new ones are a new object */
	private tuned: object = null;
	/** How much of the sun gets to the ground, 0 (night, overcast) to 1 (blue sky) */
	public sunlit: number = 0;
	/** The colour grade (#520), read by the shader of the picture */
	private readonly grade = createFilm();
	private readonly toSun: any = new THREE.Vector3();
	private readonly toMoon: any = new THREE.Vector3();
	private groundHeight: number = NaN;
	/** Of the sun, nearest first */
	public getShadows: () => any[] = () => [];
	private quality: number = 0;
	private hasCorners: boolean = true;
	private hasGlare: boolean = true;

	private readonly finish: any;
	/** 0 by day, 1 in the dark */
	private readonly night: {value: number};

	public constructor(renderer: any, scene: any, camera: any, {createOutdoorLight, OUTDOOR_KEYS}: Outdoor) {
		this.table = createLightTable(OUTDOOR_KEYS);
		this.takeTuning();
		const params = new URLSearchParams(location.search);
		// ?cloudlayer=0 restores the original cloudless sky; ?naturalstars=0 restores the previous stars.
		this.outdoor = createOutdoorLight(THREE, TSL, {
			sun: this.sun, moon: this.table.moon, keys: this.table.keys, cloudLayer: params.get('cloudlayer') !== '0', film: this.grade.film, layered: true,
			naturalStars: params.get('naturalstars') !== '0',
			// the lighter pictures and phones leave the step `bounce` out: without this all the land turned blue there (#1411)
			bounceAlways: true
		});
		scene.add(this.sun, this.sun.target, this.outdoor.fill);
		const depth = withNightDepth(this.outdoor);
		this.night = depth.night;

		if (isIslandShown()) {
			const {fog, background} = withTownMist(this.outdoor.uniforms, depth.node, this.outdoor.skyNode);

			scene.fogNode = fog;
			scene.backgroundNode = background;
		} else {
			scene.fogNode = depth.node;
			scene.backgroundNode = this.outdoor.skyNode;
		}

		this.outdoor.filmColor(renderer);
		// The night sky would show its steps
		renderer.dithering = true;
		this.renderer = renderer;
		this.finish = this.outdoor.finish({renderer, scene, camera, ao, bloom, shadows: () => this.getShadows()});

		const asked = params.get('cloud');

		// the scenery mode has a sky of its own (#1236)
		const usual = isIslandShown() ? ScenerySky.clouds : null;

		this.clouds = asked === null ? usual : THREE.MathUtils.clamp(Number(asked) || 0, 0, 1);
	}

	/** The config may come after the start */
	private takeTuning(): void {
		if (this.tuned !== Tuning.light) {
			this.tuned = Tuning.light;
			this.table.set(LightKeys, Tuning.light.moon, Sky.night);
			this.grade.update();
		}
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
		this.takeTuning();

		const {sunDirection, moonDirection} = systemManager.getSystem(MapTimeSystem);
		const {x, z} = systemManager.getSystem(SceneSystem).objects.camera.position;
		const height = systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true) ?? 0;

		// The mist lies on the land around: a step over a ledge does not move it
		this.groundHeight = Number.isNaN(this.groundHeight) ? height : THREE.MathUtils.lerp(this.groundHeight, height, 0.02);

		this.toSun.set(-sunDirection.x, -sunDirection.y, -sunDirection.z).normalize();

		const sunHeight = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this.toSun.y, -1, 1)));
		const {dayHeights: [dayFrom, dayFull], overcast, night} = Sky;
		const day = THREE.MathUtils.smoothstep(sunHeight, dayFrom, dayFull);
		const usual = this.clouds ?? overcast.clouds * THREE.MathUtils.smoothstep(sunHeight, overcast.rises[0], overcast.rises[1]);
		const clouds = Math.max(usual, weather.state.clouds);
		const moment = this.outdoor.apply({
			toSun: this.toSun,
			toMoon: this.toMoon.set(-moonDirection.x, -moonDirection.y, -moonDirection.z),
			ground: this.groundHeight,
			clouds,
			mist: Tuning.light.mist * weather.state.mist,
			fillPower: Tuning.light.fill,
			// the white grey day of the usual picture, and the less bright sky of rain (`light.overcast` of the config)
			overcast,
			rain: weather.state.rain
		});

		this.sunlit = day * (1 - clouds);
		this.night.value = THREE.MathUtils.smoothstep(-sunHeight, -2, 8);
		// the usual values of the moment, times what the config asks for
		this.outdoor.uniforms.air.value *= Tuning.light.haze;
		this.renderer.toneMappingExposure *= Tuning.light.exposure * THREE.MathUtils.lerp(night.lift, 1, day);
		this.sun.intensity *= Tuning.light.sun;

		this.sun.target.position.copy(position);
		this.sun.position.copy(position).addScaledVector(this.outdoor.toLight, SunDistance);

		const strongest = Math.max(...moment.horizon, ...moment.ground, 1e-4);
		const [r, g, b] = [0, 1, 2].map(i => (moment.horizon[i] + moment.zenith[i]) / 2);

		this.skyLight.intensity = strongest * Math.PI * Tuning.light.fill;
		this.skyLight.color.setRGB(r, g, b).multiplyScalar(1 / strongest).add(this.spread(moment.fill, strongest));
		this.skyLight.groundColor.setRGB(moment.ground[0], moment.ground[1], moment.ground[2]).multiplyScalar(1 / strongest)
			.add(this.spread(moment.fill, strongest));
	}

	private spread(fill: number[], strongest: number): any {
		return new THREE.Color().setRGB(fill[0], fill[1], fill[2]).multiplyScalar(1 / strongest / Math.PI);
	}
}
