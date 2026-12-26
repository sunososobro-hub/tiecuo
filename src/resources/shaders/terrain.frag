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
#include <RNM>
#include <ground>
#include <water>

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

bool isPointMasked(vec2 maskUV, sampler2D mask) {
    vec2 size = vec2(textureSize(mask, 0));
    return texelFetch(mask, ivec2(maskUV * size), 0).r > 0.5;
}

float luminance(vec3 color) {
    return dot(color, vec3(0.3, 0.6, 0.1));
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

    vec3 detailMapNormal = groundTexture(tDetailMaps, 1., groundPosition, GRASS_SIZE).rgb;

    vec3 waterUV = vec3(0);
    waterUV.xy = transformWater0.xy + vWaterUV * transformWater0.zw;

    if (vMixFactor > 7300.) {
        waterUV.xy = transformWater1.xy + vWaterUV * transformWater1.zw;
        waterUV.z = 1.;
    }

    float waterSample = texture(tWater, waterUV).r;
    float waterFactor = waterSample * waterMask;

    // The ground of Army at the Walls (兵臨城下): one earth everywhere. Grass and trodden patches only tint it, every
    // change is wide, and the large patches of light and dark are slight. The maps give light and dark, not colour
    // Sampled through noise, so the texture does not lie in a grid
    vec2 bent = groundPosition + vec2(groundNoise(groundPosition / 27. + 3.), groundNoise(groundPosition / 48. + 9.)) * 5.;
    float near = 1. - smoothstep(0.08, 0.6, pixelSize);

    vec3 soil = groundTexture(tUsageMaps, 2., groundPosition, 2.7).rgb;
    vec3 soilNormal = groundTexture(tUsageMaps, 3., groundPosition, 2.7).rgb;
    float grain = mix(1., luminance(soil) / 0.35, 0.7 * near + 0.15);
    float coarse = luminance(groundTexture(tUsageMaps, 2., bent.yx, 14.).rgb) / 0.35;
    float light = grain * mix(1., coarse, 0.35);

    float patchy = groundNoise(bent / 11.) * 0.55 + groundNoise(bent / 3.7 + 40.) * 0.3 + groundNoise(groundPosition / 1.1 + 80.) * 0.15;
    float grass = smoothstep(0.25, 0.75, patchy);
    float straw = smoothstep(0.25, 0.75, groundNoise(bent / 29. + 17.));
    float trodden = smoothstep(0.35, 0.8, groundNoise(bent / 16. + 61.) * 0.7 + groundNoise(groundPosition / 2.3 + 12.) * 0.3);
    vec3 blades = groundTexture(tUsageMaps, 4., groundPosition, 2.).rgb;
    float blade = mix(1., luminance(blades) / 0.3, 0.55 * near);

    vec3 earth = mix(vec3(0.47, 0.39, 0.28), vec3(0.54, 0.46, 0.33), trodden);
    vec3 green = mix(vec3(0.38, 0.41, 0.23), vec3(0.53, 0.48, 0.28), straw);
    float cover = grass * (1. - 0.6 * trodden) * 0.85;

    outColor = vec4(mix(earth * light, green * blade * mix(1., coarse, 0.3), cover), 1);
    outColor.rgb *= 0.9 + 0.2 * groundNoise(bent / 43. + 5.);
    outGlow = vec3(0);
    outRoughnessMetalnessF0 = vec3(0.8, 0, 0.005);
    vec3 detailNormal = mix(soilNormal, detailMapNormal, cover);

    // Around houses and beside roads (the mask): concrete, then a wide way through bare earth and gravel to the land.
    // usageFactor falls from 1 at the mask to 0 about 5 m from it
    if (usageFactor > 0.) {
        float ragged = (groundNoise(groundPosition / 2.9 + 23.) - 0.5) * 0.3 + (groundNoise(groundPosition / 0.8 + 70.) - 0.5) * 0.14;
        float reach = usageFactor + ragged * (1. - smoothstep(0.85, 1., usageFactor));

        float stony = smoothstep(0.02, 0.55, reach) * smoothstep(0.3, 0.75, groundNoise(groundPosition / 1.7 + 33.) * 0.6 + reach * 0.4);
        vec3 gravel = groundTexture(tUsageMaps, 6., groundPosition, 2.2).rgb;
        outColor.rgb = mix(outColor.rgb, earth * light, smoothstep(0., 0.6, reach) * 0.7);
        outColor.rgb = mix(outColor.rgb, vec3(0.53, 0.48, 0.39) * mix(1., luminance(gravel) / 0.38, near), stony * 0.75);

        // tone: stains and joints between the slabs, weeds in them
        vec3 yard = groundYard(groundPosition, 0.5, pixelSize);
        vec3 concrete = mix(vec3(0.53, 0.5, 0.43), vec3(luminance(groundTexture(tUsageMaps, 0., groundPosition, 3.).rgb)), 0.25);
        concrete *= mix(1., yard.z, 0.6) * (0.93 + 0.14 * groundNoise(bent / 6.));
        float laid = smoothstep(0.45, 0.8, reach);
        outColor.rgb = mix(outColor.rgb, concrete, laid);

        vec3 concreteNormal = groundTexture(tUsageMaps, 1., groundPosition, 3.).rgb;
        detailNormal = mix(mix(detailNormal, soilNormal, smoothstep(0., 0.6, reach)), concreteNormal, laid);
    }

    outNormal = packNormal(getNormal(detailNormal));

    if (waterFactor > 0.5) {
        // The mask has no distance to the bank
        Water water = getWater(tWaterNormal, tDetailNoise, groundPosition, TILE_SIZE * DETAIL_UV_SCALE, WATER_OPEN, pixelSize, time);

        outColor = vec4(water.color, 0.5);
        outGlow = vec3(0);
        outNormal = packNormal(vec3(modelViewMatrix * vec4(water.normal, 0)));
        outRoughnessMetalnessF0 = vec3(water.roughness, 0, WATER_F0);
    }

    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
