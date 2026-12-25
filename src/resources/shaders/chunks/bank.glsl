// The land side of rivers, streams and ponds: wet mud, pebbles, weeds; a concrete wall in town. Needs <ground> and tMap of projected.frag
// As LandReach in shores.ts
#define BANK_REACH 6.
#define WALL_WIDTH 1.6
// Layers of tMap, see ProjectedTextures
#define BANK_SOIL 23
#define BANK_GRASS 24
#define BANK_GRAVEL 33
#define BANK_CONCRETE 39

struct Bank {
	vec3 color;
	// As in a normal map, Z is up
	vec3 normal;
	float roughness;
	// Under 0.5 the ground below shows
	float cover;
};

// Meters to the water's edge, positive on water. Nature draws no straight lines, a wall does
float getWaterLine(float shore, vec2 at, bool isTown) {
	if (isTown) {
		return shore;
	}

	return shore + (groundNoise(at / 6.1 + 5.) - 0.5) * 2. + (groundNoise(at / 1.7 + 21.) - 0.5) * 0.9 + (groundNoise(at / 0.45 + 33.) - 0.5) * 0.25;
}

vec3 bankNormal(int layer, vec2 at, float size) {
	return groundTexture(tMap, LAYER(layer) + 1., at, size).xyz * 2. - 1.;
}

// dry: meters from the water's edge
Bank getBank(float dry, vec2 at, bool isTown, float pixel) {
	float fine = groundNoise(at / 0.9 + 9.) * 0.6 + groundNoise(at / 0.27 + 70.) * 0.4;
	float big = groundNoise(at / 7.3 + 14.) * 0.6 + groundNoise(at / 2.3 + 51.) * 0.4;

	if (isTown) {
		// Stained and mossy up to the high water mark, then the bare top of the wall
		vec3 concrete = groundTexture(tMap, LAYER(BANK_CONCRETE), at, 3.).rgb;
		float top = smoothstep(0., max(0.03, pixel), dry - 1.15);
		float stain = 1. - smoothstep(0.1, 0.8, dry + (fine - 0.5) * 0.5);
		vec3 slope = concrete * mix(vec3(0.72), vec3(0.34, 0.37, 0.28), stain);
		// A shadow line below the top
		slope *= 1. - 0.45 * smoothstep(0.95, 1.12, dry);

		return Bank(
			mix(slope, concrete * 1.08, top),
			bankNormal(BANK_CONCRETE, at, 3.),
			mix(mix(0.8, 0.35, stain), 0.85, top),
			1. - step(WALL_WIDTH, dry)
		);
	}

	vec3 soil = groundTexture(tMap, LAYER(BANK_SOIL), at, 2.7).rgb;
	// River mud is greyer than field soil
	soil = mix(soil, vec3(dot(soil, vec3(0.35, 0.5, 0.15))) * vec3(1.12, 1.03, 0.86), 0.7);
	vec3 gravel = groundTexture(tMap, LAYER(BANK_GRAVEL), at, 1.6).rgb;
	vec3 weeds = groundTexture(tMap, LAYER(BANK_GRASS), at, 2.).rgb * mix(vec3(0.85, 0.85, 0.7), vec3(1.5, 1.3, 1.05), fine * 0.6 + big * 0.4);

	float wet = 1. - smoothstep(0.2, 1.5, dry + (fine - 0.5) * 0.8);
	float stones = groundBlend(smoothstep(0.32, 0.55, big) * (1. - smoothstep(2., 4., dry)), soil.g, gravel.g, 0.2);
	float growth = groundBlend(smoothstep(0.9, 3.4, dry + (big - 0.5) * 3.5), 0.5, fine, 0.25);

	vec3 color = mix(mix(soil, gravel, stones), weeds, growth);
	color *= mix(vec3(1), vec3(0.5, 0.5, 0.47), wet);
	vec3 normal = mix(mix(bankNormal(BANK_SOIL, at, 2.7), bankNormal(BANK_GRAVEL, at, 1.6), stones), vec3(0, 0, 1), growth * 0.5);

	// Breaks up into tufts and crumbs instead of ending at a line
	float cover = 1. - smoothstep(1.6, BANK_REACH - 1., dry + (big - 0.5) * 2.2) + (fine - 0.5) * 0.6 + (groundNoise(at / 0.11 + 3.) - 0.5) * 0.9 * (1. - smoothstep(0.05, 0.2, pixel));

	return Bank(color, normalize(normal), mix(0.92, 0.38, wet), cover);
}
