#include <versionPrecision>

in vec2 vUv;

uniform PerInstanceType {
    float textureId;
    float foliage;
};

uniform sampler2DArray tMap;

vec4 readDiffuse(vec2 uv) {
    return texture(tMap, vec3(uv, textureId));
}

/** Small copies of a cut-out picture lose their leaves: the further, the less it takes to be there */
float getFoliageAlpha(float alpha) {
    vec2 texel = fwidth(vUv * vec2(textureSize(tMap, 0).xy));

    return alpha * (1. + 0.25 * max(0., log2(max(texel.x, texel.y))));
}

void main() {
    // Of the crossed pictures of a far plant only the one seen from above casts a shadow: the upright ones would
    // shade each other in hard stripes. In the far picture of meshmoor it is every fourth square of eight in a row
    if (foliage > 1.5 && mod(floor(vUv.x * 8.), 4.) != 3.) {
        discard;
    }

    vec4 color = readDiffuse(vUv);

    if (foliage > 0.5 ? getFoliageAlpha(color.a) < 0.4 : color.a < 0.5) {
        discard;
    }
}
