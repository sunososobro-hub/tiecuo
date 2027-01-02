import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {float, If, normalGeometry, smoothstep, sRGBTransferEOTF, texture, uv, vec2, vec3} from 'three/tsl';
import {createPicture, Surface} from "~/app/three/train/surfaces";
import {isPhone} from "~/app/three/engineChoice";
import {getGroundPlace} from "~/app/three/groundNodes";
import {MaterialScale} from "~/app/three/materialScale";

// The cast concrete of the scenery train (#1392): viaducts, piers, columns, platforms and the tunnel. The picture (meshmoor
// `concrete_formed`) has the joints, tie holes and small bubbles, partmoor `concrete` what water and years do. Numbers:
// `materials.trainConcrete` of config.json (docs/tuning.md). How the picture lies on a shape: lib/scenery/trainConcrete.ts

const Name = 'base/textures/surface/concrete_formed';
/** Until the color has come: its middle */
const Plain = [151, 150, 146];
const Level = [128, 128, 255];
const Rough = [200, 0, 0];

/** tile: meters of one picture */
export default function createCastConcrete(tile: number): Surface {
	const phone = isPhone();
	const look = MaterialScale.trainConcrete;
	// one comes as near as an arm's length to a column of a platform
	const diffuse = createPicture(`${Name}${phone ? '' : '_1024'}_c`, Plain, true);
	const pictures = [diffuse];
	const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: 0.9});
	let rough: any = float(0.84);

	// a phone has the color alone
	if (!phone) {
		const normal = createPicture(`${Name}_n`, Level, false);
		const mask = createPicture(`${Name}_mask`, Rough, false);

		material.normalNode = TSL.normalMap(texture(normal.picture), vec2(look.normal, look.normal.negate()));
		rough = texture(mask.picture).r;
		pictures.push(normal, mask);
	}

	pictures.forEach(({picture}, i) => {
		picture.anisotropy = i ? 1 : 4;
	});

	const color = texture(diffuse.picture).rgb;
	const tint = vec3(look.red, look.green, look.blue);

	// what the picture is multiplied with, in light. On a phone that is too dear: a column before one's eyes took a third longer to draw (#1392)
	const worn = phone ? sRGBTransferEOTF(tint) : TSL.Fn(() => {
		const {at, pixel} = getGroundPlace(uv().mul(tile));
		const {concreteWall} = Partmoor.concreteNodes(TSL, Partmoor.groundNodes(TSL));
		// v goes down the picture
		const place = {at: vec2(at.x, at.y.negate()), pixel, below: at.y};
		// its joints are in the picture, and nothing here stands in water
		const bare = {quality: 'low', form: 0, moss: 0, tone: 0, streak: 0};
		// the picture has clouds of its own, which come back every few meters: without these one sees that from afar
		const shade = tint.mul(concreteWall(place, {...bare, tone: look.tone}).color).toVar();
		// water runs down what stands, not along what lies, and not farther than this (`concreteWall`)
		const stands = smoothstep(0.5, 0.75, normalGeometry.y.abs()).oneMinus().toVar();

		If(stands.greaterThan(0).and(at.y.lessThan(look.streakLength.mul(2.2))), () => {
			shade.mulAssign(concreteWall(place, {
				...bare, streak: look.streak.mul(stands), streakShare: look.streakShare, streakLength: look.streakLength
			}).color);
		});

		return sRGBTransferEOTF(shade);
	})();

	material.colorNode = color.mul(worn);
	material.roughnessNode = rough;

	let isAsked = false;

	return {material, request: (): void => {
		if (!isAsked) {
			isAsked = true;
			pictures.forEach(({load}) => load().catch(error => console.error('train concrete:', error)));
		}
	}};
}
