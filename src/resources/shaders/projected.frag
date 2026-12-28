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
#include <ground>
#include <water>
#include <RNM>
#include <getScreenDoorFactor>

// Layers of tMap, see ProjectedTextures
#define FRINGE 128
#define FRINGE_UV_METERS 20.
#define ASPHALT 2
#define ASPHALT_ROAD 15
#define ASPHALT_UNMARKED_ROAD 16
#define CONCRETE_UNMARKED_ROAD 18
#define GRAVEL 33
#define SHORE 255
#define ROAD_PAINT 42
#define RED_PAINT 43
#define LAYER(id) float((id - 1) * 3)
#define ROAD_LANES 8.
#define LANE_METERS 3.
#define ROAD_UV_METERS 12.

#define GRAVEL_MEAN 0.386

// Distance in metres to a painted line, turned into its share of the pixel
float paintLine(float distance, float halfWidth, float pixelSize) {
	float soft = max(0.012, pixelSize * 0.7);
	return (1. - smoothstep(halfWidth - soft, halfWidth + soft, distance)) * min(1., halfWidth * 2. / max(pixelSize, 0.001));
}

// Asphalt made of small stones, looked after: even colour, crisp lines, a few quiet repairs, dust only at the very edge.
// The stones come from the gravel texture: the road texture has 5 cm per pixel, which is a blur when walking on it
void wearRoad(inout vec3 color, inout vec3 normal, inout float roughness) {
	float size = TILE_SIZE * DETAIL_UV_SCALE;
	vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;
	float pixelSize = length(fwidth(vPosition.xz));
	float big = groundNoise(at / 17.) * 0.55 + groundNoise(at / 5.3 + 40.) * 0.3 + groundNoise(at / 1.4 + 80.) * 0.15;
	float fine = groundNoise(at / 1.9 + 9.) * 0.6 + groundNoise(at / 0.45 + 70.) * 0.4;
	bool isAsphalt = vTextureId <= ASPHALT_UNMARKED_ROAD || vTextureId == ASPHALT + FRINGE;
	bool isMarked = vTextureId == ASPHALT_ROAD || vTextureId == CONCRETE_UNMARKED_ROAD - 1;

	vec3 bare = isMarked ? texture(tMap, vec3(vUv, LAYER(vTextureId + 1))).rgb : color;
	float stone = 0.5;

	if (isAsphalt) {
		float light = dot(groundTexture(tMap, LAYER(GRAVEL), at, 0.8).rgb, vec3(0.3, 0.6, 0.1));
		stone = clamp(0.5 + (light - GRAVEL_MEAN) * 3.5, 0., 1.);
		bare = vec3(0.3, 0.3, 0.295) * mix(0.9, 1.1, smoothstep(0.25, 0.75, big)) * mix(0.96, 1.04, fine) * mix(0.62, 1.38, stone);

		vec3 stoneNormal = groundTexture(tMap, LAYER(GRAVEL) + 1., at, 0.8).xyz * 2. - 1.;
		normal = normalize(vec3(stoneNormal.xy * 0.45, 1.));
		roughness = 0.9;
	}

	if (vTextureId == ASPHALT || vTextureId == ASPHALT + FRINGE) {
		color = bare;
		return;
	}

	// The whole number in front of the U says how many lanes there are, see getRoadUV
	float code = floor(vUv.x / 3.);
	float lanes = mod(code, 81.);
	float forward = mod(lanes, 9.);
	float backward = floor(lanes / 9.);
	float left = 0.5 - forward / ROAD_LANES;
	float right = 0.5 + backward / ROAD_LANES;
	float across = vUv.x - code * 3. - 1.;
	float edge = min(across - left, right - across) * ROAD_LANES * LANE_METERS;
	// Across the road only, so lines stay sharp when looking along it
	float sidePixel = fwidth(vUv.x) * ROAD_LANES * LANE_METERS;
	vec2 road = vec2((across - left) * ROAD_LANES * LANE_METERS, vUv.y * ROAD_UV_METERS);

	if (isAsphalt) {
		// Repairs: a few rectangles along the road, slightly darker, with a thin seam of tar
		vec2 cell = floor(road / vec2(LANE_METERS, 14.));
		vec2 seed = cell + vec2(floor(code / 81.) * 37., 0.) + floor(mod(detailTextureOffset / TILE_SIZE + 0.5, 64.)) * vec2(311., 173.) + 500.;
		vec2 inCell = road - cell * vec2(LANE_METERS, 14.);
		vec2 extent = vec2(0.4 + 0.5 * groundHash(seed + 3.), 0.6 + 2. * groundHash(seed + 7.));
		vec2 center = mix(extent + 0.3, vec2(LANE_METERS, 14.) - extent - 0.3, vec2(groundHash(seed + 11.), groundHash(seed + 13.)));
		vec2 outside = abs(inCell - center) - extent;
		float border = max(outside.x, outside.y);
		float exists = step(groundHash(seed), 0.14);
		float soft = max(0.02, pixelSize);
		bare *= 1. - 0.13 * exists * (1. - smoothstep(-soft, soft, border));
		bare *= 1. - 0.3 * exists * paintLine(abs(border), 0.02, pixelSize);

		// Tyres leave two smooth, slightly darker tracks in each lane
		float track = abs(abs(fract(road.x / LANE_METERS) - 0.5) * LANE_METERS - 0.75);
		bare *= 1. - 0.09 * (1. - smoothstep(0.1, 0.45, track));
	}

	color = bare;

	if (isMarked) {
		float middle = (across - 0.5) * ROAD_LANES * LANE_METERS;
		// The seed counts to 8, streets without a line in the middle add 8 to it
		bool isDivided = code < 648.;
		float yellow = isDivided && forward > 0. && backward > 0. ? paintLine(abs(abs(middle) - 0.12), 0.06, sidePixel) : 0.;
		float white = paintLine(abs(edge - 0.7), 0.075, sidePixel);

		// Between lanes of one direction: 4 m of line, 6 m without
		float lane = abs(fract(road.x / LANE_METERS + 0.5) - 0.5) * LANE_METERS;
		float dash = paintLine(abs(mod(road.y, 10.) - 5.), 2., pixelSize);
		white = max(white, isDivided ? paintLine(lane, 0.05, sidePixel) * dash * step(1., edge) * step(1., abs(middle)) : 0.);

		// Paint fills the gaps between the stones and wears off their tops first
		float worn = 0.1 + 0.45 * smoothstep(0.62, 0.9, stone * 0.55 + fine * 0.25 + big * 0.35);
		vec3 shade = vec3(mix(0.9, 1.05, stone));
		color = mix(color, vec3(0.78, 0.775, 0.75) * shade, white * (1. - worn));
		color = mix(color, vec3(0.8, 0.6, 0.13) * shade, yellow * (1. - worn));
	}

	// Dust and small stones collect against the edge, they do not reach the line
	if (edge < 0.4) {
		float dust = smoothstep(0.26, 0., edge + (fine - 0.5) * 0.22);
		vec3 gravel = groundTexture(tMap, LAYER(GRAVEL), at, 2.2).rgb;
		color = mix(color, gravel, dust * 0.65);
		roughness = mix(roughness, 0.95, dust);
	}
}

vec3 sampleNormalMap() {
	vec2 size = vec2(textureSize(tNormal, 0));
	vec3 level0 = sampleCatmullRom(tNormal, vec3(vNormalUV.xy, 0), size).xyz;
	vec3 level1 = sampleCatmullRom(tNormal, vec3(vNormalUV.zw, 1), size).xyz;
	float factor = smoothstep(NORMAL_MIX_FROM, NORMAL_MIX_TO, vNormalMixFactor);

	return mix(level0, level1, factor);
}

#include <bank>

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

	if (vTextureId == 0 || vTextureId == SHORE) {
		// Meters to the bank; plain water is out of reach of any
		float shore = vTextureId == SHORE ? vUv.x : WATER_OPEN;

		float size = TILE_SIZE * DETAIL_UV_SCALE;
		vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;

		if (vTextureId == SHORE) {
			bool isTown = vUv.y > 0.5;
			shore = getWaterLine(shore, at, isTown);

			if (shore < 0.) {
				Bank bank = getBank(-shore, at, isTown, length(fwidth(vPosition.xz)));

				if (bank.cover < 0.5) {
					discard;
				}

				#if USE_HEIGHT == 1
					vec3 slopeNormal = sampleNormalMap();
				#else
					vec3 slopeNormal = vec3(0, 1, 0);
				#endif

				outColor = vec4(bank.color, 1);
				outGlow = vec3(0);
				outNormal = packNormal(vec3(modelViewMatrix * vec4(normalBlendUnpackedRNM(slopeNormal.xzy, bank.normal).xzy, 0)));
				outRoughnessMetalnessF0 = vec3(bank.roughness, 0, 0.03);
				outMotion = getMotionVector(vClipPos, vClipPosPrev);
				outObjectId = 0u;

				return;
			}
		}

		Water water = getWater(tWaterNormal, tWaterNoise, at, size, shore, length(fwidth(vPosition.xz)), time);

		outColor = vec4(water.color, 0.5);
		outGlow = vec3(0);
		outNormal = packNormal(vec3(modelViewMatrix * vec4(water.normal, 0)));
		outRoughnessMetalnessF0 = vec3(water.roughness, 0, WATER_F0);
		outMotion = getMotionVector(vClipPos, vClipPosPrev);
		outObjectId = 0u;

		return;
	}

	int textureId = vTextureId;
	vec2 uv = vUv;

	if (textureId >= FRINGE) {
		// The edge of an area (addFringe): U runs across it. Ragged patches, fewer towards the outside and the inside
		float size = TILE_SIZE * DETAIL_UV_SCALE;
		vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;
		float patches = groundNoise(at / 2.6 + 31.) * 0.55 + groundNoise(at / 0.9 + 5.) * 0.3 + groundNoise(at / 0.3) * 0.15;

		if (abs(vUv.x * 2. - 1.) > smoothstep(0.22, 0.78, patches)) {
			discard;
		}

		textureId -= FRINGE;
		uv = (vPosition.xz + detailTextureOffset) / FRINGE_UV_METERS;
	}

	int layer = (textureId - 1) * 3;
	vec4 color = texture(tMap, vec3(uv, layer));
	vec3 normalMapUnpacked = texture(tMap, vec3(uv, layer + 1)).xyz * 2. - 1.;
	vec3 mask = texture(tMap, vec3(uv, layer + 2)).rgb;

	#if IS_EXTRUDED == 0
		if (vTextureId == ROAD_PAINT || vTextureId == RED_PAINT) {
			// White paint, whole and clean: a little darker where wheels go over it
			float size = TILE_SIZE * DETAIL_UV_SCALE;
			vec2 at = fract((vPosition.xz + detailTextureOffset) / size) * size;
			float wear = groundNoise(at / 0.9 + 21.) * 0.6 + groundNoise(at / 0.12 + 57.) * 0.4;

			color = vec4((vTextureId == RED_PAINT ? vec3(0.45, 0.045, 0.03) : vec3(0.82, 0.815, 0.79)) * mix(1., 0.86, smoothstep(0.4, 0.8, wear)), 1.);
			normalMapUnpacked = vec3(0, 0, 1);
			mask = vec3(0.85, 0, 0);
		}
	#endif

	if (color.a - getScreenDoorFactor(gl_FragCoord.x, gl_FragCoord.y) < 0.) {
		discard;
	}

	#if IS_EXTRUDED == 0
		if (textureId == ASPHALT || (textureId >= ASPHALT_ROAD && vTextureId <= CONCRETE_UNMARKED_ROAD)) {
			wearRoad(color.rgb, normalMapUnpacked, mask.r);
		}
	#endif

	#if USE_HEIGHT == 1
		vec3 heightMapWorldNormal = sampleNormalMap();
	#else
		vec3 heightMapWorldNormal = vec3(0, 1, 0);
	#endif

	mat3 tbn = getTBN(vNormal, vPosition, vec2(uv.x, 1. - uv.y));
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
