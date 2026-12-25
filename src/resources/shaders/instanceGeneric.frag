#include <versionPrecision>
#include <gBufferOut>

in vec2 vUv;
in vec3 vColor;
in vec3 vNormal;
in vec3 vPosition;
in vec4 vClipPos;
in vec4 vClipPosPrev;
in float vTiled;
in vec2 vWall;

uniform MainBlock {
    mat4 projectionMatrix;
    mat4 modelMatrix;
    mat4 viewMatrix;
    mat4 modelViewMatrixPrev;
};

uniform PerInstanceType {
    float textureId;
};

uniform sampler2DArray tMap;

#include <packNormal>
#include <getMotionVector>

vec4 readDiffuse(vec2 uv) {
    return texture(tMap, vec3(uv, textureId));
}

// Ceramic tiles 24 x 6 cm in running bond, as on the walls of /street/. Far away the joints fade to their average
float getTileShade(vec2 wall) {
    vec2 tile = wall / vec2(0.24, 0.06);
    tile.x += 0.5 * mod(floor(tile.y), 2.);

    vec2 width = fwidth(wall / vec2(0.24, 0.06));
    vec2 joint = vec2(0.03, 0.12);
    vec2 edge = 0.5 - abs(fract(tile) - 0.5);
    vec2 line = 1. - smoothstep(joint - width * 0.5, joint + width * 0.5, edge);
    float coverage = mix(line.x + line.y - line.x * line.y, 0.28, clamp(max(width.x, width.y) * 1.5 - 0.3, 0., 1.));
    // Every tile is fired a little differently
    float tone = fract(sin(dot(floor(tile), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;

    return 1. - 0.3 * coverage + 0.12 * tone * (1. - clamp(width.y * 2. - 0.5, 0., 1.)) + 0.084;
}

vec3 getNormal() {
    return normalize(vNormal) * (float(gl_FrontFacing) * 2. - 1.);
}

void main() {
    vec4 color = readDiffuse(vUv);

    if (color.a < 0.5) {
        discard;
    }

    float shade = vTiled > 0.5 ? getTileShade(vWall) : 1.;

    outColor = vec4(color.rgb * vColor * shade, 1);
    outGlow = vec3(0);
    outNormal = packNormal(getNormal());
    outRoughnessMetalnessF0 = vec3(0.8, 0, 0.03);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
