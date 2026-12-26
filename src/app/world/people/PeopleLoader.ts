import '../../../../partmoor/people.js';
import {bakePose, readMotions} from "./bakePeople";
import ModelLibrary from "../ModelLibrary";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Data = 'styles/taiwan/realistic/characters/people/';
const Clips = 'styles/modern/realistic/characters/people_clips.glb';
// The other models are pinned to an older commit of the library; moving that pin would change the town too
const DataRef = '07ba0bdea99a834b12b1ba5215f471ae7b04aafa';
/** How many different people there are on the street */
const Looks = 16;
const Level = 1;
export const Frames = {Walk: 20, Idle: 8};

export interface PersonModels {
	Walk: ModelSourceBuffers[];
	Idle: ModelSourceBuffers[];
	/** Height compared with the data's 1.70 m */
	tall: number;
}

export interface People {
	models: PersonModels[];
	/** The one picture everybody's skin, hair and clothes are on */
	picture: ImageBitmap;
}

/** People come only from the model library (R2 behind a CDN). Without it the streets stay empty */
export default async function loadPeople(): Promise<People> {
	const [male, female, webp, clips] = await Promise.all([
		ModelLibrary.loadRemote(`${Data}male.bin`, DataRef),
		ModelLibrary.loadRemote(`${Data}female.bin`, DataRef),
		ModelLibrary.loadRemote(`${Data}people.webp`, DataRef),
		ModelLibrary.loadRemote(Clips)
	]);
	const picture = await createImageBitmap(new Blob([webp], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
	const maker = Partmoor.createPeople({male, female});
	const motions = readMotions(clips, Frames);
	const models: PersonModels[] = [];

	for (let seed = 0; seed < Looks; seed++) {
		const person = maker.make(seed, {level: Level});
		const {indices, uv, color} = person.mesh;
		const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
		const build = (motion: string): ModelSourceBuffers[] => motions[motion].map(tracks => (
			{...bakePose(person, tracks), uv, color, indices, boundingBox}
		));

		models.push({Walk: build('Walk'), Idle: build('Idle'), tall: person.tall});
		// one person per turn, so the picture keeps moving
		await new Promise(resolve => setTimeout(resolve));
	}

	return {models, picture};
}
