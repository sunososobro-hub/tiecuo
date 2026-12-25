// Rivers, streams, ponds and the sea. Needs <ground> and <textureNoTile>
#define WATER_F0 0.03
// Meters to the bank where nothing knows how far it is
#define WATER_OPEN 1000.

struct Water {
	vec3 color;
	vec3 normal;
	float roughness;
};

vec2 waterWaves(sampler2D normalTexture, sampler2D noiseTexture, vec2 at, float size, float repeats, vec2 drift, float time) {
	// Whole repeats per size, so there is no seam where the coordinates start again
	return textureNoTile(noiseTexture, normalTexture, (at + drift * time) / size, 256. * repeats, repeats).xy * 2. - 1.;
}

// at: Mercator meters, starting again every `size`; shore: meters to the bank; pixel: meters one pixel covers; time: seconds
Water getWater(sampler2D normalTexture, sampler2D noiseTexture, vec2 at, float size, float shore, float pixel, float time) {
	vec2 slope =
		waterWaves(normalTexture, noiseTexture, at, size, 9., vec2(0.5, 0.3), time) * 0.8 +
		waterWaves(normalTexture, noiseTexture, at.yx, size, 23., vec2(0.35, -0.45), time) * 0.8 +
		waterWaves(normalTexture, noiseTexture, at, size, 61., vec2(-0.2, 0.25), time) * 0.6 * (1. - smoothstep(0.03, 0.2, pixel));
	// Calm and rough stretches
	float wind = groundNoise(at / 37. + time * 0.02) * 0.6 + groundNoise(at / 11. - time * 0.03) * 0.4;
	slope *= mix(0.35, 1.1, smoothstep(0.25, 0.75, wind)) * mix(0.4, 1., smoothstep(0., 3., shore)) * mix(1., 0.45, smoothstep(0.05, 0.6, pixel));

	// Muddy: silt drifts along in clouds, the bed shines through near the bank
	float silt = groundNoise(at / 29. + time * 0.01) * 0.5 + groundNoise(at / 9. + 30. - time * 0.015) * 0.3 + groundNoise(at / 3.1 + 60.) * 0.2;
	float depth = smoothstep(0., 9., shore + (silt - 0.5) * 3.);
	vec3 deep = mix(vec3(0.21, 0.262, 0.205), vec3(0.268, 0.302, 0.225), smoothstep(0.25, 0.75, silt));
	vec3 color = mix(vec3(0.37, 0.36, 0.26), deep, sqrt(depth));
	// Keeps the ripples visible where there is no sun and no sky to reflect
	color *= 1. + clamp(dot(slope, vec2(0.8, 0.6)), -0.5, 0.5) * 0.5;

	// Far away the waves are smaller than a pixel: a rougher surface instead of sparks
	return Water(color, normalize(vec3(slope.x, 1. / 0.35, slope.y)), mix(0.07, 0.16, smoothstep(0.05, 1.5, pixel)));
}
