// Runs inside a page that has built a scene with three.js: hands out the still things of a region as plain numbers, for convert.py (#1194).
// How to call it is in docs/scenery-areas.md. Nothing here knows where the scene comes from: the caller says which objects count.

/**
 * @param source.THREE, source.scene
 * @param source.takes (object) => false leaves the object and what hangs on it out (people, glows, hills)
 * @param boxes [[x0, y0, z0, x1, y1, z1]]: triangles with their middle in one of these are taken
 * @returns {materials, images}: positions, normals, uvs as base64 of Float32Array, three vertices for each triangle, in world meters
 */
function captureScene({THREE, scene, takes = () => true}, boxes) {
	const buckets = new Map(), images = new Map();
	const isIn = (x, y, z) => boxes.some(b => x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5]);
	const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], middle = new THREE.Vector3();
	const edgeA = new THREE.Vector3(), edgeB = new THREE.Vector3(), flat = new THREE.Vector3(), normal = new THREE.Vector3();

	const getImage = map => {
		const {image} = map;

		if (!image || !image.width) return null;
		if (!images.has(image)) {
			const canvas = document.createElement('canvas');

			[canvas.width, canvas.height] = [image.width, image.height];

			if (image.data) {
				const pixels = new ImageData(image.width, image.height), step = image.data.length / image.width / image.height;

				for (let i = 0; i < image.width * image.height; i++) {
					for (let k = 0; k < 4; k++) pixels.data[i * 4 + k] = k < step ? image.data[i * step + k] : 255;
				}

				canvas.getContext('2d').putImageData(pixels, 0, 0);
			} else {
				canvas.getContext('2d').drawImage(image, 0, 0);
			}

			images.set(image, {id: images.size, width: image.width, height: image.height, png: canvas.toDataURL('image/png').split(',')[1]});
		}

		return images.get(image).id;
	};
	const getBucket = (material, tint) => {
		const key = `${material.uuid}|${tint ? tint.getHexString() : ''}`;

		if (!buckets.has(key)) {
			const color = material.color ? material.color.clone() : new THREE.Color(1, 1, 1);

			if (tint) color.multiply(tint);
			if (material.map) material.map.updateMatrix();
			buckets.set(key, {
				position: [], normal: [], uv: [], color: [], out: {
					name: material.name || '', type: material.type, tint: color.toArray(), image: material.map ? getImage(material.map) : null,
					flipY: material.map ? material.map.flipY : false, roughness: material.roughness ?? 0.9, metalness: material.metalness ?? 0,
					glow: material.emissive ? material.emissive.clone().multiplyScalar(material.emissiveIntensity ?? 1).toArray() : [0, 0, 0],
					flat: Boolean(material.flatShading), twoSided: material.side !== THREE.FrontSide, opacity: material.transparent ? material.opacity : 1,
					cutout: Boolean(material.transparent || material.alphaTest), matrix: material.map ? material.map.matrix.elements.slice() : null
				}
			});
		}

		return buckets.get(key);
	};
	const addMesh = (mesh, matrix, tint) => {
		const {geometry} = mesh, {position, normal: normals, uv, color} = geometry.attributes, {index} = geometry;
		const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		const count = index ? index.count : position.count;
		const groups = Array.isArray(mesh.material) && geometry.groups.length ? geometry.groups : [{start: 0, count, materialIndex: 0}];
		const turn = new THREE.Matrix3().getNormalMatrix(matrix), isTurned = matrix.determinant() < 0;

		for (const group of groups) {
			const material = materials[group.materialIndex];

			if (!material || material.visible === false || material.isShaderMaterial) continue;
			const end = Math.min(count, group.start + group.count);

			for (let i = group.start; i + 2 < end; i += 3) {
				const at = [0, isTurned ? 2 : 1, isTurned ? 1 : 2].map(k => index ? index.getX(i + k) : i + k);

				at.forEach((v, k) => corners[k].fromBufferAttribute(position, v).applyMatrix4(matrix));
				middle.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
				if (!isIn(middle.x, middle.y, middle.z)) continue;
				flat.crossVectors(edgeA.subVectors(corners[1], corners[0]), edgeB.subVectors(corners[2], corners[0]));
				if (!(flat.length() > 1e-7)) continue;
				flat.normalize();

				const bucket = getBucket(material, tint);

				at.forEach((v, k) => {
					bucket.position.push(corners[k].x, corners[k].y, corners[k].z);
					if (material.flatShading || !normals) normal.copy(flat);
					else normal.fromBufferAttribute(normals, v).applyMatrix3(turn).normalize();
					bucket.normal.push(normal.x, normal.y, normal.z);
					bucket.uv.push(uv ? uv.getX(v) : 0, uv ? uv.getY(v) : 0);
					if (material.vertexColors && color) bucket.color.push(color.getX(v), color.getY(v), color.getZ(v));
					else bucket.color.push(1, 1, 1);
				});
			}
		}
	};
	const visit = object => {
		if (!object.visible || !takes(object)) return;

		if (object.isInstancedMesh) {
			const one = new THREE.Matrix4();

			for (let i = 0; i < object.count; i++) {
				const tint = object.instanceColor ? new THREE.Color().fromBufferAttribute(object.instanceColor, i) : null;

				object.getMatrixAt(i, one);
				addMesh(object, one.premultiply(object.matrixWorld), tint);
			}
		} else if (object.isMesh && object.geometry.attributes.position) {
			addMesh(object, object.matrixWorld, null);
		}

		object.children.forEach(visit);
	};
	const pack = list => {
		const bytes = new Uint8Array(new Float32Array(list).buffer);
		let text = '';

		for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
		return btoa(text);
	};

	scene.updateMatrixWorld(true);
	scene.children.forEach(visit);
	return {
		images: [...images.values()],
		materials: [...buckets.values()].filter(b => b.position.length)
			.map(({out, ...lists}) => ({...out, ...Object.fromEntries(Object.entries(lists).map(([name, list]) => [name, pack(list)]))}))
	};
}

if (typeof module !== 'undefined') module.exports = captureScene;
