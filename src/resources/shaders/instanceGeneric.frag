#include <versionPrecision>
#include <gBufferOut>

in vec2 vUv;
in vec3 vColor;
in vec3 vNormal;
in vec3 vPosition;
in vec4 vClipPos;
in vec4 vClipPosPrev;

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

vec3 getNormal() {
    return normalize(vNormal) * (float(gl_FrontFacing) * 2. - 1.);
}

void main() {
    vec4 color = readDiffuse(vUv);

    if (color.a < 0.5) {
        discard;
    }

    outColor = vec4(color.rgb * vColor, 1);
    outGlow = vec3(0);
    outNormal = packNormal(getNormal());
    outRoughnessMetalnessF0 = vec3(0.8, 0, 0.03);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
