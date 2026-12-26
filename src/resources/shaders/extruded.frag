#include <versionPrecision>
#include <gBufferOut>

#define WINDOW_GLOW_COLOR vec3(1, 0.9, 0.7)

in vec3 vColor;
in vec2 vUv;
in vec3 vNormal;
in vec3 vPosition;
flat in int vTextureId;
flat in uint vObjectId;
in vec4 vClipPos;
in vec4 vClipPosPrev;

uniform PerMesh {
    mat4 modelViewMatrix;
    mat4 modelViewMatrixPrev;
    uint tileId;
};

uniform PerMaterial {
    mat4 projectionMatrix;
    float windowLightThreshold;
};

uniform sampler2DArray tMap;
uniform sampler2D tNoise;

#include <packNormal>
#include <getMotionVector>
#include <getTBN>

vec4 getColorValue(int textureId, float mask, vec3 tintColor) {
    vec3 color = mix(vec3(1), tintColor, mask);
    return texture(tMap, vec3(vUv, textureId * 4)) * vec4(color, 1);
}

vec3 getMaskValue(int textureId) {
    return texture(tMap, vec3(vUv, textureId * 4 + 2)).xyz;
}

vec3 getGlowColor(int textureId) {
    return texture(tMap, vec3(vUv, textureId * 4 + 3)).xyz;
}

vec3 getNormalValue(int textureId) {
    mat3 tbn = getTBN(vNormal, vPosition, vec2(vUv.x, 1. - vUv.y));
    vec3 mapValue = texture(tMap, vec3(vUv, textureId * 4 + 1)).xyz * 2. - 1.;
    vec3 normal = normalize(tbn * mapValue);

    normal *= float(gl_FrontFacing) * 2. - 1.;

    return normal;
}

// The inside of the opened houses (roomLook.ts): vUv is in meters, vColor carries the light of the room
#define INTERIOR 64

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// 1 on the joints between pieces of this size, fading to nothing when they get thinner than a pixel
float getJoint(vec2 p, vec2 size, float thickness) {
    vec2 d = (0.5 - abs(fract(p / size) - 0.5)) * size;
    vec2 w = max(fwidth(p), vec2(0.001));
    vec2 line = 1. - smoothstep(vec2(thickness) - w, vec2(thickness) + w, d);

    return max(line.x, line.y) * clamp(1.5 - max(w.x, w.y) / thickness * 0.25, 0., 1.);
}

void paintInterior() {
    vec3 color = vColor;
    float glow = 0.7;
    float roughness = 0.9;

    if (vTextureId == INTERIOR) {
        color *= 0.97 + 0.06 * hash(floor(vUv * 40.));
    } else if (vTextureId == INTERIOR + 1) {
        vec2 size = vec2(0.6);
        color *= 0.94 + 0.12 * hash(floor(vUv / size));
        color *= 1. - 0.35 * getJoint(vUv, size, 0.006);
        roughness = 0.45;
    } else if (vTextureId == INTERIOR + 2) {
        vec2 size = vec2(0.9, 0.14);
        vec2 p = vUv + vec2(0.31 * floor(vUv.y / size.y), 0.);
        color *= 0.82 + 0.3 * hash(floor(p / size));
        color *= 0.95 + 0.1 * hash(floor(vec2(p.x * 3., p.y * 120.)));
        color *= 1. - 0.4 * getJoint(p, size, 0.004);
        roughness = 0.6;
    }

    if (vTextureId == INTERIOR + 4) {
        // the sky behind the glass, dark at night
        float night = clamp(windowLightThreshold, 0., 1.);
        color = mix(mix(vec3(0.62, 0.74, 0.8), vec3(0.8, 0.9, 1.), fract(vUv.y * 0.7)), vec3(0.07, 0.09, 0.16), night);
        glow = 1.1;
        roughness = 0.2;
    } else if (vTextureId == INTERIOR + 5) {
        glow = 2.4;
    }

    // the light comes from the room itself; little is left to the sun and the sky, which do not get in
    outColor = vec4(color * 0.35, 1);
    outGlow = pow(color, vec3(2.2)) * glow * 0.5;
    outNormal = packNormal(normalize(vNormal) * (float(gl_FrontFacing) * 2. - 1.));
    outRoughnessMetalnessF0 = vec3(roughness, 0, 0.02);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}

void main() {
    if (vTextureId >= INTERIOR) {
        paintInterior();
        return;
    }

    vec3 mask = getMaskValue(vTextureId);
    float noiseTextureWidth = vec2(textureSize(tNoise, 0)).r;

    vec2 windowUV = vec2(
        floor((vUv.x + (floor(vUv.y) * 3.)) * 0.25),
        vUv.y
    ) / noiseTextureWidth;
    float windowNoise = texture(tNoise, windowUV).r;
    float glowFactor = 1.;
    float threshold = 1. - windowLightThreshold * 0.5;

    if (windowNoise <= threshold) {
        glowFactor = 0.;
    } else {
        glowFactor = fract(windowNoise * 10.) * 0.6 + 0.4;
    }

    outColor = getColorValue(vTextureId, mask.b, vColor);
    //outColor = vec4(fract(vUv), 0, 1);
    outGlow = getGlowColor(vTextureId) * WINDOW_GLOW_COLOR * glowFactor;
    outNormal = packNormal(getNormalValue(vTextureId));
    outRoughnessMetalnessF0 = vec3(mask.r, mask.g, 0.03);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = vObjectId;
}