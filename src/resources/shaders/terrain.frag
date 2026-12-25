#include <versionPrecision>
#include <gBufferOut>

#define GRASS_SIZE 4.

in vec4 vNormalUV;
in vec2 vDetailUV;
in vec2 vWaterUV;
in vec2 vMaskUV;
in vec3 vNormal;
in vec3 vPosition;
in vec4 vClipPos;
in vec4 vClipPosPrev;
in vec3 vCenter;
in vec3 vBiomeColor;
in float vMixFactor;

uniform PerMesh {
    mat4 modelViewMatrix;
    mat4 modelViewMatrixPrev;
    vec4 transformNormal0;
    vec4 transformNormal1;
    vec4 transformWater0;
    vec4 transformWater1;
    vec3 transformMask;
    float size;
    float segmentCount;
    vec2 detailTextureOffset;
    int levelId;
    vec2 cameraPosition;
};

uniform PerMaterial {
    mat4 projectionMatrix;
    vec2 biomeCoordinates;
    float time;
    vec2 usageRange;
};

uniform sampler2DArray tNormal;

uniform sampler2DArray tWater;
uniform sampler2D tWaterMask;

uniform sampler2DArray tUsage;
uniform sampler2D tUsageMask;

uniform sampler2DArray tUsageMaps;
uniform sampler2DArray tDetailMaps;
uniform sampler2D tDetailNoise;
uniform sampler2D tWaterNormal;

#include <packNormal>
#include <getMotionVector>
#include <sampleCatmullRom>
#include <getTBN>
#include <textureNoTile>
#include <sampleWaterNormal>
#include <RNM>
#include <ground>

vec3 sampleNormalMap() {
    vec2 size = vec2(textureSize(tNormal, 0));
    vec3 level0 = sampleCatmullRom(tNormal, vec3(vNormalUV.xy, 0), size).xyz;
    vec3 level1 = sampleCatmullRom(tNormal, vec3(vNormalUV.zw, 1), size).xyz;
    float factor = smoothstep(NORMAL_MIX_FROM, NORMAL_MIX_TO, vMixFactor);

    return mix(level0, level1, factor);
}

vec3 getNormal(vec3 normalTextureValue) {
    #if USE_HEIGHT == 1
        vec3 heightMapNormal = sampleNormalMap();
    #else
        vec3 heightMapNormal = vec3(0, 1, 0);
    #endif

    vec3 normalMapUnpacked = normalTextureValue * 2. - 1.;
    vec3 reorientedNormal = normalBlendUnpackedRNM(heightMapNormal, normalMapUnpacked);

    return vec3(modelViewMatrix * vec4(reorientedNormal, 0));
}

float edgeFactor() {
    float widthFactor = 1.;
    vec3 d = fwidth(vCenter.xyz);
    vec3 a3 = smoothstep(vec3(0), d * widthFactor, vCenter.xyz);

    return min(min(a3.x, a3.y), a3.z);
}

vec3 getWaterNormalMapValue(vec2 uv) {
    vec3 col = texture(tWaterNormal, uv).rgb;
    col.y = 1. - col.y;
    return col * 2. - 1.;
}

bool isPointMasked(vec2 maskUV, sampler2D mask) {
    vec2 size = vec2(textureSize(mask, 0));
    return texelFetch(mask, ivec2(maskUV * size), 0).r > 0.5;
}

void main() {
    if (edgeFactor() > 0.9) {
        //discard;
    }

    float waterMask = 1.;

    if (
        vMaskUV.x >= 0. && vMaskUV.x <= 1. && vMaskUV.y >= 0. && vMaskUV.y <= 1. &&
        isPointMasked(vMaskUV, tWaterMask)
    ) {
        waterMask = 0.;
    }

    float usageFactor = 0.;

    if (vMaskUV.x >= 0. && vMaskUV.x <= 1. && vMaskUV.y >= 0. && vMaskUV.y <= 1.) {
        vec2 usageMaskSize = vec2(textureSize(tUsageMask, 0));
        vec2 usageTextureSize = vec2(textureSize(tUsage, 0));

        vec2 maskTexelUV = vMaskUV * usageMaskSize;
        float tileId = texelFetch(tUsageMask, ivec2(maskTexelUV), 0).r;

        vec2 tileUV = fract(maskTexelUV);

        tileUV *= usageTextureSize / (usageTextureSize + USAGE_TEXTURE_PADDING * 2.);
        tileUV += USAGE_TEXTURE_PADDING / usageTextureSize;

        float layerIndex = floor(tileId * 255.);

        if (layerIndex != 255.) {
            usageFactor = 1. - texture(tUsage, vec3(tileUV, layerIndex)).r;
        }
    }

    vec2 normalizedTileUV = fract(vDetailUV / (TILE_SIZE * DETAIL_UV_SCALE));
    // Mercator meters
    vec2 groundPosition = normalizedTileUV * TILE_SIZE * DETAIL_UV_SCALE;
    float pixelSize = length(fwidth(vDetailUV));

    // Fields are patchy: some places drier, some darker
    float dryness = groundNoise(groundPosition / 60.) * 0.45 + groundNoise(groundPosition / 13.) * 0.3 + groundNoise(groundPosition / 2.1) * 0.25;
    vec3 detailNormal = groundTexture(tDetailMaps, 1., groundPosition, GRASS_SIZE).rgb;
    vec3 detailColor = groundTexture(tDetailMaps, 0., groundPosition, GRASS_SIZE).rgb * mix(vBiomeColor, vec3(0.42, 0.47, 0.23), 0.65);
    detailColor *= mix(vec3(0.95, 1.05, 0.95), vec3(1.42, 1.3, 1.35), smoothstep(0.25, 0.75, dryness));

    vec3 waterUV = vec3(0);
    waterUV.xy = transformWater0.xy + vWaterUV * transformWater0.zw;

    if (vMixFactor > 7300.) {
        waterUV.xy = transformWater1.xy + vWaterUV * transformWater1.zw;
        waterUV.z = 1.;
    }

    float waterSample = texture(tWater, waterUV).r;
    float waterFactor = waterSample * waterMask;

    outColor = vec4(detailColor, 1);
    outGlow = vec3(0);
    outRoughnessMetalnessF0 = vec3(0.8, 0, 0.005);

    // As on the sample street (/street/): soil, moss and gravel lie in uneven patches, in town and in the fields
    float big = groundNoise(groundPosition / 17.) * 0.55 + groundNoise(groundPosition / 5.3 + 40.) * 0.3 + groundNoise(groundPosition / 1.4 + 80.) * 0.15;
    float fine = groundNoise(groundPosition / 1.9 + 9.) * 0.6 + groundNoise(groundPosition / 0.45 + 70.) * 0.4;
    vec3 soil = groundTexture(tUsageMaps, 2., groundPosition, 2.7).rgb;
    vec3 soilNormal = groundTexture(tUsageMaps, 3., groundPosition, 2.7).rgb;
    vec3 moss = groundTexture(tUsageMaps, 5., groundPosition, 3.4).rgb * vec3(0.8, 1.08, 1.02);
    float mossPatch = smoothstep(0.5, 0.68, 1. - big + (fine - 0.5) * 0.3);

    float bare = smoothstep(0.54, 0.68, big + (fine - 0.5) * 0.45);
    outColor.rgb = mix(outColor.rgb, moss, mossPatch * 0.7);
    outColor.rgb = mix(outColor.rgb, soil, bare);
    detailNormal = mix(detailNormal, soilNormal, bare);

    // Built-up land: patches of concrete, soil, weeds, moss and gravel
    if (usageFactor > 0.) {
        vec3 yard = groundYard(groundPosition, 0.5 * smoothstep(0., 0.8, usageFactor), pixelSize);
        vec3 concrete = groundTexture(tUsageMaps, 0., groundPosition, 3.).rgb * yard.z;
        vec3 weeds = groundTexture(tUsageMaps, 4., groundPosition, 2.).rgb;
        // Uneven growth, or it looks like a lawn
        weeds *= mix(vec3(0.62, 0.72, 0.7), vec3(1.38, 1.18, 1.2), groundNoise(groundPosition / 0.45) * 0.5 + groundNoise(groundPosition / 2.6 + 7.) * 0.5);
        float weedHeight = clamp(weeds.g * 2.2 - 0.35, 0., 1.);
        float weedFactor = groundBlend(yard.y, soil.r, weedHeight, 0.2);
        // Weeds hang over the edge of the concrete
        float concreteFactor = smoothstep(0.25, 0.75, yard.x - weedHeight * 0.3 * (1. - yard.x));

        // Gravel in heaps here and there, and in a band where the built-up land gives way to grass
        float border = smoothstep(0.1, 0.45, usageFactor) * (1. - smoothstep(0.55, 0.95, usageFactor));
        float heap = smoothstep(0.6, 0.7, groundNoise(groundPosition / 3.7 + 23.) * 0.65 + fine * 0.35);
        float gravelFactor = max(heap, border * smoothstep(0.25, 0.6, fine));
        vec3 gravel = groundTexture(tUsageMaps, 6., groundPosition, 2.2).rgb;
        vec3 bareGround = mix(mix(soil, moss, mossPatch), gravel, gravelFactor);

        vec3 usedColor = mix(mix(bareGround, weeds, weedFactor), concrete, concreteFactor);
        vec3 concreteNormal = groundTexture(tUsageMaps, 1., groundPosition, 3.).rgb;
        vec3 usedNormal = mix(mix(soilNormal, detailNormal, weedFactor), concreteNormal, concreteFactor);
        float edge = groundBlend(usageFactor, groundNoise(groundPosition / 0.6), 0.5, 0.3);

        outColor.rgb = mix(outColor.rgb, usedColor, edge);
        detailNormal = mix(detailNormal, usedNormal, edge);
    }

    outNormal = packNormal(getNormal(detailNormal));

    if (waterFactor > 0.5) {
        normalizedTileUV = vec2(normalizedTileUV.y, 1. - normalizedTileUV.x);

        vec3 waterNormal = sampleWaterNormal(tWaterNormal, tDetailNoise, normalizedTileUV, time);
        vec3 mvWaterNormal = vec3(modelViewMatrix * vec4(waterNormal, 0));

        outColor = vec4(0.15, 0.2, 0.25, 0.5);
        outGlow = vec3(0);
        outNormal = packNormal(mvWaterNormal);
        outRoughnessMetalnessF0 = vec3(0.05, 0, 0.03);
    }

    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
