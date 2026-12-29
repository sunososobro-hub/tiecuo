import * as TSL from 'three/tsl';

// Depth at night (#740): the outdoor air starts 100 m out and is nearly black after dark, so the street is one flat
// sheet. This adds a little pale air to what is farther away. It is the same fog node, not a second fog: no extra draws.
// 自己寫 outdoor 夜霧：partmoor outdoor 的空氣在 100 公尺內沒有，要改它得換版；先在這裡包一層

/** Metres: none up to here, all from the second on; gone again between the last two, so the map from the air stays */
const Near = 10;
const Full = 75;
const FadeFrom = 160;
const FadeTo = 420;
/** Linear RGB, added */
const Veil = [0.022, 0.034, 0.06];

/** `night` of the answer is for the caller to set, 0 by day */
export default function withNightDepth(outdoor: any): {node: any; night: {value: number}} {
	const {uniform, Fn, vec3, vec4, positionWorld, cameraPosition, smoothstep} = TSL;

	const night = uniform(0);
	const node = Fn(() => {
		const base = outdoor.airNode.toVar();
		const far = positionWorld.sub(cameraPosition).length();
		const share = smoothstep(Near, Full, far).mul(smoothstep(FadeFrom, FadeTo, far).oneMinus())
			// none when the player has turned the fog off
			.mul(night).mul(outdoor.uniforms.air.greaterThan(0).select(1, 0));

		return vec4(base.rgb.add(vec3(...Veil).mul(share)), base.a);
	})();

	return {node, night};
}
