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
    float foliage;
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

/** Small copies of a cut-out picture lose their leaves: the further, the less it takes to be there */
float getFoliageAlpha(float alpha) {
    vec2 texel = fwidth(vUv * vec2(textureSize(tMap, 0).xy));

    return alpha * (1. + 0.25 * max(0., log2(max(texel.x, texel.y))));
}

void main() {
    vec4 color = readDiffuse(vUv);

    float alpha = foliage > 0.5 ? getFoliageAlpha(color.a) : color.a;

    // The pictures of a far plant cross each other: the one seen from its edge would show as a line
    if (foliage > 1.5) {
        vec3 face = normalize(cross(dFdx(vPosition), dFdy(vPosition)));
        alpha *= smoothstep(0.12, 0.5, abs(dot(face, normalize(vPosition))));
    }

    if (alpha < (foliage > 0.5 ? 0.4 : 0.5)) {
        discard;
    }

    float shade = vTiled > 0.5 ? getTileShade(vWall) : 1.;

    outColor = vec4(color.rgb * vColor * shade, 1);
    outGlow = vec3(0);
    // Normals of leaves point out from the crown: turned round on their backs, half of a tree would be black
    outNormal = packNormal(foliage > 0.5 ? normalize(vNormal) : getNormal());
    outRoughnessMetalnessF0 = vec3(foliage > 0.5 ? 0.95 : 0.8, 0, 0.03);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
