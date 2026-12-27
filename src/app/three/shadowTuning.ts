import {Tuning} from "~/lib/game/tuning";

interface Shadow {
	bias: number;
	normalBias: number;
}

/** @param setting of the settings page: high, medium, low */
export function getShadowSize(setting: string, phone: boolean): number {
	return Math.round((setting === 'high' ? 4096 : (setting === 'low' || phone ? 1024 : 2048)) * Tuning.light.shadowSize);
}

/** Meters from the camera, at the best picture quality */
export function getShadowFar(phone: boolean): number {
	return (phone ? 400 : 1200) * Tuning.light.shadowFar;
}

/** @param maps of the cascades, nearest first, once they are there: they are copies, and CSMShadowNode gives each farther one more bias */
export function setShadowBias(sun: Shadow, maps: Shadow[]): void {
	const {shadowBias, shadowNormalBias} = Tuning.light;

	sun.bias = shadowBias;
	sun.normalBias = shadowNormalBias;
	maps.forEach((map, i) => {
		map.bias = shadowBias * (i + 1);
		map.normalBias = shadowNormalBias;
	});
}
