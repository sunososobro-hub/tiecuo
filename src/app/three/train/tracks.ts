import * as THREE from 'three/webgpu';
import createSurface, {Surface} from "~/app/three/train/surfaces";
import {makeBed, makeRails, TrackShape} from "~/lib/scenery/trainTracks";
import type {TrackBed, TrackRun} from "~/lib/scenery/train";
import type {Piece} from "~/app/three/train/line";

// The tracks of the scenery train (#1282): bed and rails of each run of track. What they look like is in lib/scenery/trainTracks.ts

const Pictures: Record<TrackBed, string> = {slab: 'track_slab', sleepers: 'track_sleepers'};
/** Meters from the camera beyond which a rail is its head alone: its sides are thinner than a pixel there */
const SidesWithin = 250;

function createPiece({shape, along, uv, index}: TrackShape, material: any, within?: number): Piece {
	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.BufferAttribute(shape.slice(), 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	geometry.setIndex(index);

	return {mesh: new THREE.Mesh(geometry, material), shape, along, within};
}

export default function createTracks(): (run: TrackRun, middle: {shape: Float32Array; along: Float32Array}) => Piece[] {
	const beds: Partial<Record<TrackBed, Surface>> = {};
	const head = new THREE.MeshStandardNodeMaterial({color: '#b4b8bb', roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide});
	const side = new THREE.MeshStandardNodeMaterial({color: '#5d4030', roughness: 0.95, side: THREE.DoubleSide});

	return ([bed, , , at, low], {shape, along}): Piece[] => {
		const surface = beds[bed] ??= createSurface(Pictures[bed]);
		const rails = makeRails(shape, along);

		surface.request();

		return [
			createPiece(makeBed(shape, along, at, low), surface.material),
			createPiece(rails.head, head),
			createPiece(rails.side, side, SidesWithin)
		];
	};
}
