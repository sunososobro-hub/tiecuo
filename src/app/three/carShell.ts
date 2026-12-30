import * as THREE from 'three/webgpu';
import letGo from "~/app/three/letGo";
import {createCarPictures, CarPictures} from "~/app/three/carMaterials";
import {isPhone} from "~/app/three/engineChoice";
import loadCarModel, {AccentNames, CarLevel} from "~/app/world/street/carModels";
import {CarKinds} from "~/lib/game/cars";

// The body of one's own car around its inside (#569): doors, hood, roof. As ludeng does it, the library's body stays and
// what the cockpit brings itself is left out

export const HiddenNodes = ['cabin', 'cabin_light', 'windshield', 'steering_wheel'];

export default class CarShell {
	/** At the middle of the car on the road, x to the left, z to the front */
	public readonly group: any = new THREE.Group();
	private shown: string = null;
	private pictures: CarPictures = null;

	/** @param kind index in `CarKinds` */
	public show(kind: number, paint: number): void {
		const key = `${kind} ${paint}`;

		if (key === this.shown) {
			return;
		}

		this.shown = key;
		this.clear();
		this.load(key, kind, paint).catch(e => console.warn('No body around the inside of the car', e));
	}

	private async load(key: string, kind: number, paint: number): Promise<void> {
		const {body, paints} = CarKinds[kind];
		// close to the eyes; a phone has less memory to spare
		const model = await loadCarModel(body, isPhone() ? CarLevel.Mid : CarLevel.Near);
		const pictures = await createCarPictures(model, isPhone() ? 1024 : 2048);

		// another car by now
		if (key !== this.shown) {
			Object.values(pictures).forEach(picture => picture.dispose());
			return;
		}

		const attributes = {
			position: new THREE.BufferAttribute(model.position, 3),
			normal: new THREE.BufferAttribute(model.normal, 3),
			uv: new THREE.BufferAttribute(model.uv, 2)
		};
		const byMaterial: Map<typeof model.parts[number]['material'], Map<boolean, number[]>> = new Map();

		for (const {node, material, image, start, count} of model.parts) {
			if (HiddenNodes.includes(node)) {
				continue;
			}

			const byPicture = byMaterial.get(material) ?? new Map<boolean, number[]>();
			const indices = byPicture.get(Boolean(image)) ?? [];

			for (let i = start; i < start + count; i++) {
				indices.push(model.indices[i]);
			}

			byMaterial.set(material, byPicture.set(Boolean(image), indices));
		}

		const [main, accent = 0] = paints[paint];

		for (const [material, byPicture] of byMaterial) {
			for (const [hasPicture, indices] of byPicture) {
				const geometry = new THREE.BufferGeometry();

				Object.entries(attributes).forEach(([name, attribute]) => geometry.setAttribute(name, attribute));
				geometry.setIndex(indices);

				const look = new THREE.MeshStandardNodeMaterial({
					side: THREE.DoubleSide, roughness: material.roughness, metalness: material.metalness,
					transparent: material.isBlended, opacity: material.color[3], depthWrite: !material.isBlended
				});

				if (material.name === 'Paint') {
					look.color.setHex(main);
				} else if (AccentNames.includes(material.name)) {
					look.color.setHex(accent);
				} else {
					look.color.setRGB(material.color[0], material.color[1], material.color[2]);
				}

				if (hasPicture) {
					look.map = pictures.color;
					look.normalMap = pictures.normal;
					// glTF counts up the picture the other way
					look.normalScale.set(1, -1);
					look.roughnessMap = look.metalnessMap = pictures.surface;
					look.roughness = look.metalness = 1;
				}

				const mesh = new THREE.Mesh(geometry, look);

				// around the eyes: never out of view as a whole
				mesh.frustumCulled = false;
				this.group.add(mesh);
			}
		}

		this.pictures = pictures;
	}

	private clear(): void {
		for (const mesh of [...this.group.children]) {
			mesh.removeFromParent();
			letGo(mesh);
		}

		Object.values(this.pictures ?? {}).forEach(picture => {
			picture.dispose();
			picture.image.close();
		});
		this.pictures = null;
	}
}
