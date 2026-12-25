// Grass blades that grow where partmoor's `ground` shows grass: the same GLSL decides both, so blades and ground texture never disagree.
// One instanced draw call; the field travels with the camera and every tuft stays at its own place in the world. No CPU work per tuft.
import * as THREE from 'three';

/**
 * @param {object} o
 *   lines, grass, moss, bare   GLSL: the `lines` given to layerGround, then amounts 0..1 from `at` (world x, z): long grass, short tufts, none
 *   size, spacing              metres: side of the square that has blades, distance between tufts
 */
export function createGrass({lines, grass, moss, bare, size, spacing, y = 0}) {
	const count = Math.round(size / spacing), side = count * spacing, BLADES = 5;
	const position = [], index = [];      // position: x across the blade (-1..1), height along it (0..1), which blade
	for (let b = 0; b < BLADES; b++) {
		const n = position.length / 3;
		position.push(-1, 0, b, 1, 0, b, -.7, .4, b, .7, .4, b, -.4, .75, b, .4, .75, b, 0, 1, b);
		index.push(...[0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6].map(i => i + n));
	}
	const geometry = new THREE.InstancedBufferGeometry(), cells = new Float32Array(count * count * 2);
	for (let i = 0; i < count * count; i++) cells.set([(i % count) * spacing, Math.floor(i / count) * spacing], i * 2);
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => +(i % 3 === 1)), 3));
	geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2)); geometry.setIndex(index); geometry.instanceCount = count * count;
	const uniforms = {grassCentre: {value: new THREE.Vector2()}, grassWalker: {value: new THREE.Vector3(0, -99, 0)}, grassTime: {value: 0}};
	const material = new THREE.MeshLambertMaterial({side: THREE.DoubleSide});
	material.onBeforeCompile = s => {
		Object.assign(s.uniforms, uniforms);
		s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 cell; uniform vec2 grassCentre; uniform vec3 grassWalker; uniform float grassTime; varying vec3 vBlade;${Partmoor.GROUND_GLSL}`)
			.replace('#include <begin_vertex>', `vec2 home = mod(cell - grassCentre + ${(side / 2).toFixed(4)}, ${side.toFixed(4)}) - ${(side / 2).toFixed(4)} + grassCentre;
	vec2 id = floor(home / ${spacing.toFixed(4)} + .5);
	vec2 at = id * ${spacing.toFixed(4)} + (vec2(groundHash(id), groundHash(id + 17.)) - .5) * ${(spacing * 1.1).toFixed(4)};
	${lines}
	float none = clamp(float(${bare}), 0., 1.), tall = clamp(float(${grass}), 0., 1.) * (1. - none), low = clamp(float(${moss}), 0., 1.) * (1. - none) * .45;
	float lot = groundHash(id + 53.), here = step(lot, max(tall, low)) * step(.001, max(tall, low));
	float fade = 1. - smoothstep(.7, 1., length(at - grassCentre) / ${(side / 2).toFixed(4)});
	float blade = position.z, up = position.y, one = groundHash(id + blade * 7. + 101.), two = groundHash(id + blade * 13. + 211.);
	float clump = groundNoise(at / 2.6 + 33.);
	float long_ = (lot < tall ? .1 + .3 * clump * clump + .1 * one : .05 + .04 * one) * here * fade;
	float turn = (blade + two) * 6.2832 / ${BLADES}.;
	vec2 out_ = vec2(cos(turn), sin(turn)), across = vec2(-out_.y, out_.x);
	// turned a little to the camera, so no blade is seen only from its edge; far ones stay about a pixel wide
	vec2 seen = at - cameraPosition.xz; float far = length(vec3(seen.x, cameraPosition.y, seen.y));
	vec2 facing = normalize(vec2(-seen.y, seen.x) + .0001); across = normalize(mix(across, facing * sign(dot(facing, across) + .0001), .5));
	float wide = max(.008 + .006 * two, far * .0007) * step(.001, long_);
	float wind = (groundNoise(at / 4. - vec2(grassTime * .9, grassTime * .35)) - .4) * .7 + sin(grassTime * 2.3 + two * 6.28) * .06;
	vec2 away = at - grassWalker.xz; float near = (1. - smoothstep(.25, .8, length(away))) * step(abs(grassWalker.y), .6);
	vec2 bend = out_ * (.25 + .55 * one) + vec2(.9, .35) * wind + normalize(away + .0001) * near * 1.4;
	vec3 transformed = vec3(at.x, ${y.toFixed(4)}, at.y);
	transformed.xz += out_ * .03 * two * step(.001, long_) + across * position.x * wide + bend * long_ * up * up;
	transformed.y += long_ * up * (1. - min(.6, .3 * dot(bend, bend) * up));
	float dry = smoothstep(.5, .8, groundNoise(at / 3.7 + 5.) + (two - .5) * .3);
	vBlade = mix(vec3(.040, .058, .016), mix(vec3(.19, .25, .065), vec3(.38, .30, .12), dry), up) * (.8 + .4 * one);`);
		s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBlade;')
			.replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;')
			// both sides of a blade are lit like the ground it stands on
			.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
	};
	material.customProgramCacheKey = () => 'grass';
	const mesh = new THREE.Mesh(geometry, material), ahead = new THREE.Vector3(); mesh.frustumCulled = false; mesh.receiveShadow = true;
	/** Call before each draw. walker: feet of the player, who pushes the grass aside */
	function update(camera, walker) {
		camera.getWorldDirection(ahead);
		uniforms.grassCentre.value.set(camera.position.x + ahead.x * side * .3, camera.position.z + ahead.z * side * .3);
		uniforms.grassWalker.value.set(walker.x, walker.y, walker.z); uniforms.grassTime.value = performance.now() / 1000 % 3600;
	}
	return {mesh, update, triangles: count * count * BLADES * 5};
}
