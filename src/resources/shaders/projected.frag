#include <versionPrecision>
#include <gBufferOut>

in vec2 vUv;
in vec3 vPosition;
in vec3 vLocalPosition;
in vec3 vNormal;
flat in int vNormalFollowsGround;
in vec3 vColor;
in vec4 vClipPos;
in vec4 vClipPosPrev;
in vec3 vCenter;
in vec4 vNormalUV;
flat in int vTextureId;
in float vNormalMixFactor;

uniform PerMesh {
	mat4 modelViewMatrix;
	mat4 modelViewMatrixPrev;
	vec4 transformNormal0;
	vec4 transformNormal1;
	float terrainRingSize;
	vec4 terrainRingOffset;
	int terrainLevelId;
	float segmentCount;
	vec2 cameraPosition;
	vec2 detailTextureOffset;
};

uniform PerMaterial {
	mat4 projectionMatrix;
	float time;
};

uniform sampler2DArray tMap;
uniform sampler2DArray tNormal;
uniform sampler2D tWaterNormal;
uniform sampler2D tWaterNoise;

#include <packNormal>
#include <getMotionVector>
#include <sampleCatmullRom>
#include <getTBN>
#include <textureNoTile>
#include <sampleWaterNormal>
#include <RNM>
#include <getScreenDoorFactor>
#include <ground>

// Layers of tMap, see ProjectedTextures
#define ASPHALT 2
#define ASPHALT_ROAD 15
#define ASPHALT_UNMARKED_ROAD 16
#define CONCRETE_UNMARKED_ROAD 18
#define SOIL 23
#define GRAVEL 33
#define ROAD_PAINT 42
#define LAYER(id) float((id - 1) * 3)
#define ROAD_LANES 8.
#define LANE_METERS 3.
#define ROAD_UV_METERS 12.

// Roads as on the sample street (/street/): worn asphalt with patches, faded lines, soil and gravel over the edges
void wearRoad(inout vec3 color, inout vec3 normal, inout float roughness) {
	float size = TILE_SIZE * DETAIL_UV_SCALE;
	vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;
	float pixelSize = length(fwidth(vPosition.xz));
	float big = groundNoise(at / 17.) * 0.55 + groundNoise(at / 5.3 + 40.) * 0.3 + groundNoise(at / 1.4 + 80.) * 0.15;
	float fine = groundNoise(at / 1.9 + 9.) * 0.6 + groundNoise(at / 0.45 + 70.) * 0.4;
	float tone = mix(1.15, 1.75, smoothstep(0.25, 0.75, big)) * mix(0.93, 1.07, fine);

	if (vTextureId == ASPHALT) {
		color *= tone;
		return;
	}

	// The whole number in front of the U says how many lanes there are, see getRoadUV
	float code = floor(vUv.x / 3.);
	float lanes = mod(code, 81.);
	float left = 0.5 - mod(lanes, 9.) / ROAD_LANES;
	float right = 0.5 + floor(lanes / 9.) / ROAD_LANES;
	float across = vUv.x - code * 3. - 1.;
	float edge = min(across - left, right - across) * ROAD_LANES * LANE_METERS;

	bool isAsphalt = vTextureId <= ASPHALT_UNMARKED_ROAD;
	bool isMarked = vTextureId == ASPHALT_ROAD || vTextureId == CONCRETE_UNMARKED_ROAD - 1;

	vec3 bare = isMarked ? texture(tMap, vec3(vUv, LAYER(vTextureId + 1))).rgb : color;
	vec3 paint = color;

	if (isAsphalt) {
		float line = 1. - smoothstep(0.06, 0.06 + max(0.02, pixelSize), abs(edge - 0.45));
		paint = isMarked ? mix(paint, vec3(0.8, 0.79, 0.75), line) : paint;
		bare *= tone;

		// Repairs: rectangles along the road, darker when new
		vec2 road = vec2((across - left) * ROAD_LANES * LANE_METERS, vUv.y * ROAD_UV_METERS);
		vec2 cell = floor(road / vec2(LANE_METERS, 9.));
		vec2 seed = cell + vec2(floor(code / 81.) * 37., 0.) + floor(mod(detailTextureOffset / TILE_SIZE + 0.5, 64.)) * vec2(311., 173.) + 500.;
		vec2 inCell = road - cell * vec2(LANE_METERS, 9.);
		vec2 extent = vec2(0.4 + groundHash(seed + 3.), 0.6 + 2.8 * groundHash(seed + 7.));
		vec2 center = mix(extent, vec2(LANE_METERS, 9.) - extent, vec2(groundHash(seed + 11.), groundHash(seed + 13.)));
		vec2 outside = abs(inCell - center) - extent + (fine - 0.5) * 0.06;
		float patched = (1. - smoothstep(0., max(0.03, pixelSize), max(outside.x, outside.y))) * step(groundHash(seed), 0.3);
		bare = mix(bare, bare * mix(0.5, 0.75, groundHash(seed + 17.)), patched);

		// Wheels keep the middle of each lane dark
		float wheels = 1. - smoothstep(0.1, 0.4, abs(fract(across * ROAD_LANES) - 0.5));
		bare *= 1. - 0.16 * wheels;
		paint = mix(paint, bare, patched);
	}

	if (isMarked) {
		float isPaint = smoothstep(0.12, 0.3, max(paint.r, paint.g) - max(bare.r, bare.g));
		float chips = groundNoise(at / 0.09 + 30.) * 0.6 + groundNoise(at / 0.3 + 50.) * 0.4;
		float worn = 0.2 + 0.7 * smoothstep(0.35, 0.65, chips * mix(1., 0.5, smoothstep(0.03, 0.12, pixelSize)) + (fine - 0.5) * 0.5 + (big - 0.5) * 0.3 + 0.25 * smoothstep(0.03, 0.12, pixelSize));
		color = mix(bare, paint, isPaint * (1. - worn));
	} else {
		color = bare;
	}

	if (edge < 2.) {
		float gravelAmount = smoothstep(0.75, 0.05, edge + (fine - 0.5) * 0.9 + (big - 0.45) * 1.3);
		float soilAmount = smoothstep(0.5, 0., edge + (fine - 0.5) * 0.9 + (big - 0.32) * 1.8);
		vec3 gravel = groundTexture(tMap, LAYER(GRAVEL), at, 2.2).rgb;
		vec3 soil = groundTexture(tMap, LAYER(SOIL), at, 2.7).rgb * mix(vec3(0.62, 0.72, 0.76), vec3(0.95, 1.05, 1.1), groundNoise(at / 0.35 + 15.) * 0.5 + groundNoise(at / 0.08) * 0.5);
		float stones = groundBlend(gravelAmount, 0.45, gravel.g, 0.2);
		float dirt = groundBlend(soilAmount, gravel.g, fine, 0.25);

		color = mix(mix(color, gravel, stones), soil, dirt);
		normal = mix(normal, groundTexture(tMap, LAYER(GRAVEL) + 1., at, 2.2).xyz * 2. - 1., stones * (1. - dirt));
		normal = mix(normal, groundTexture(tMap, LAYER(SOIL) + 1., at, 2.7).xyz * 2. - 1., dirt);
		roughness = mix(roughness, 0.95, max(stones, dirt));
	}
}

vec3 sampleNormalMap() {
	vec2 size = vec2(textureSize(tNormal, 0));
	vec3 level0 = sampleCatmullRom(tNormal, vec3(vNormalUV.xy, 0), size).xyz;
	vec3 level1 = sampleCatmullRom(tNormal, vec3(vNormalUV.zw, 1), size).xyz;
	float factor = smoothstep(NORMAL_MIX_FROM, NORMAL_MIX_TO, vNormalMixFactor);

	return mix(level0, level1, factor);
}

float edgeFactor() {
	float widthFactor = 1.;
	vec3 d = fwidth(vCenter.xyz);
	vec3 a3 = smoothstep(vec3(0), d * widthFactor, vCenter.xyz);

	return min(min(a3.x, a3.y), a3.z);
}

void main() {
	if (edgeFactor() > 0.9) {
		//discard;
	}

	if (vTextureId == 0) {
		vec2 normalizedUV = fract((vUv + detailTextureOffset) / (TILE_SIZE * DETAIL_UV_SCALE));
		normalizedUV = vec2(normalizedUV.y, 1. - normalizedUV.x);

		vec3 waterNormal = sampleWaterNormal(tWaterNormal, tWaterNoise, normalizedUV, time);
		vec3 mvWaterNormal = vec3(modelViewMatrix * vec4(normalBlendUnpackedRNM(vec3(0, 0, 1), waterNormal), 0));

		outColor = vec4(0.15, 0.2, 0.25, 0.5);
		outGlow = vec3(0);
		outNormal = packNormal(mvWaterNormal);
		outRoughnessMetalnessF0 = vec3(0.05, 0, 0.03);
		outMotion = getMotionVector(vClipPos, vClipPosPrev);
		outObjectId = 0u;

		return;
	}

	int layer = (vTextureId - 1) * 3;
	vec4 color = texture(tMap, vec3(vUv, layer));
	vec3 normalMapUnpacked = texture(tMap, vec3(vUv, layer + 1)).xyz * 2. - 1.;
	vec3 mask = texture(tMap, vec3(vUv, layer + 2)).rgb;

	#if IS_EXTRUDED == 0
		if (vTextureId == ROAD_PAINT) {
			// Worn white paint: the road shows through where it has flaked off
			float size = TILE_SIZE * DETAIL_UV_SCALE;
			vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;
			float wear = groundNoise(at / 0.9 + 21.) * 0.6 + groundNoise(at / 0.12 + 57.) * 0.4;

			if (wear > 0.68) {
				discard;
			}

			color = vec4(vec3(0.8, 0.79, 0.75) * mix(1., 0.78, smoothstep(0.35, 0.68, wear)), 1.);
			normalMapUnpacked = vec3(0, 0, 1);
			mask = vec3(0.85, 0, 0);
		}
	#endif

	if (color.a - getScreenDoorFactor(gl_FragCoord.x, gl_FragCoord.y) < 0.) {
		discard;
	}

	#if IS_EXTRUDED == 0
		if (vTextureId == ASPHALT || (vTextureId >= ASPHALT_ROAD && vTextureId <= CONCRETE_UNMARKED_ROAD)) {
			wearRoad(color.rgb, normalMapUnpacked, mask.r);
		}
	#endif

	#if USE_HEIGHT == 1
		vec3 heightMapWorldNormal = sampleNormalMap();
	#else
		vec3 heightMapWorldNormal = vec3(0, 1, 0);
	#endif

	mat3 tbn = getTBN(vNormal, vPosition, vec2(vUv.x, 1. - vUv.y));
	vec3 normalMapWorld = normalize(tbn * normalMapUnpacked);
	normalMapWorld *= float(gl_FrontFacing) * 2. - 1.;

	vec3 reorientedNormalWorld = normalBlendUnpackedRNM(heightMapWorldNormal.xzy, normalMapWorld.xzy).xzy;

	#if IS_EXTRUDED == 0
		vec3 reorientedNormalView = vec3(modelViewMatrix * vec4(reorientedNormalWorld, 0));
	#else
		vec3 reorientedNormalView = (vNormalFollowsGround == 1) ?
			vec3(modelViewMatrix * vec4(reorientedNormalWorld, 0)) :
			vec3(modelViewMatrix * vec4(normalMapWorld, 0));
	#endif

	outColor = color;
	outGlow = vec3(0);
	outNormal = packNormal(reorientedNormalView);
	outRoughnessMetalnessF0 = vec3(mask.xy, 0.03);
	outMotion = getMotionVector(vClipPos, vClipPosPrev);
	outObjectId = 0u;
}
