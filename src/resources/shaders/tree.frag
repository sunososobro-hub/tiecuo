#include <versionPrecision>
#include <gBufferOut>

in vec2 vUv;
in vec3 vNormal;
in vec3 vPosition;
in vec4 vClipPos;
in vec4 vClipPosPrev;
flat in int vTextureId;

uniform MainBlock {
    mat4 projectionMatrix;
    mat4 modelMatrix;
    mat4 viewMatrix;
    mat4 modelViewMatrixPrev;
};

uniform sampler2DArray tMap;

#include <packNormal>
#include <getMotionVector>
#include <getTBN>

vec4 readDiffuse(vec2 uv) {
    return texture(tMap, vec3(uv, vTextureId * 2));
}

vec4 readNormal(vec2 uv) {
    return texture(tMap, vec3(uv, vTextureId * 2 + 1));
}

vec3 getNormal() {
    mat3 tbn = getTBN(vNormal, vPosition, vUv);
    vec3 normal = normalize(tbn * (readNormal(vUv).xyz * 2. - 1.));

    normal *= float(gl_FrontFacing) * 2.0 - 1.0;

    return normal;
}

void main() {
    vec4 color = readDiffuse(vUv);

    if (color.a < 0.5) {
        discard;
    }

    // Lifted to the colour of the leaves of the models that stand in front of these pictures (objects/models/plantList.ts)
    outColor = vec4(min(color.rgb * vec3(1.3, 1.42, 1.15), 1.), 1);
    outGlow = vec3(0);
    outNormal = packNormal(getNormal());
    outRoughnessMetalnessF0 = vec3(0.9, 0, 0.03);
    outMotion = getMotionVector(vClipPos, vClipPosPrev);
    outObjectId = 0u;
}
