import bakePerson, {Person} from "./bakePeople";
import ModelLibrary from "../ModelLibrary";
import ModelPalette from "~/app/objects/models/ModelPalette";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Folder = 'styles/modern/realistic/';
const Looks = 6;
export const Frames = {Walk: 12, Idle: 4};

export interface PersonModels {
	Walk: ModelSourceBuffers[];
	Idle: ModelSourceBuffers[];
}

/** The picture painted on a body, read at each vertex: the instance shader has one shared texture, the palette */
async function getVertexColors(picture: ArrayBuffer, uv: Float32Array): Promise<Float32Array> {
	const bitmap = await createImageBitmap(new Blob([picture], {type: 'image/jpeg'}));
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const context = canvas.getContext('2d', {willReadFrequently: true});
	context.drawImage(bitmap, 0, 0);
	const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
	const colors = new Float32Array(uv.length / 2 * 3);
	const texel = (value: number, size: number): number => Math.min(size - 1, Math.max(0, Math.floor(value * size)));

	for (let i = 0; i < uv.length / 2; i++) {
		const offset = (texel(uv[i * 2 + 1], canvas.height) * canvas.width + texel(uv[i * 2], canvas.width)) * 4;

		for (let k = 0; k < 3; k++) {
			colors[i * 3 + k] = data[offset + k] / 255;
		}
	}

	return colors;
}

function toModels(person: Person, color: Float32Array): PersonModels {
	// The palette multiplies the vertex color, so every vertex points at its white texel
	const uv = ModelPalette.getUVs(new Float32Array(color.length).fill(1));
	const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
	const build = (motion: string): ModelSourceBuffers[] => person.poses[motion].map(({position, normal}) => (
		{position, normal, uv, color, indices: person.indices, boundingBox}
	));

	return {Walk: build('Walk'), Idle: build('Idle')};
}

/** People come only from the model library (R2 behind a CDN). Without it the streets stay empty */
export default async function loadPeople(): Promise<PersonModels[]> {
	const clips = await ModelLibrary.loadRemote(`${Folder}characters/people_clips.glb`);
	const results = await Promise.allSettled(Array.from({length: Looks}, async (_, i) => {
		const name = `guest_${i + 1}`;
		const [model, picture] = await Promise.all([
			ModelLibrary.loadRemote(`${Folder}characters/${name}_mid.glb`),
			ModelLibrary.loadRemote(`${Folder}tex/${name}_c.jpg`)
		]);
		const person = bakePerson(model, clips, Frames);

		return toModels(person, await getVertexColors(picture, person.uv));
	}));
	const people: PersonModels[] = [];

	for (const result of results) {
		if (result.status === 'fulfilled') {
			people.push(result.value);
		} else {
			console.error('Failed to load a person', result.reason);
		}
	}

	return people;
}
