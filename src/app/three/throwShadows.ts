import type {ForestGroup} from "~/app/three/forestParts";

/**
 * What of a wood (`createForestAround`) each shadow map and the picture draw. Nearest plants stand first in its buffers, and what is out of the
 * view lies apart before them: a shadow map takes some of both, the picture only what is seen (#1493)
 * @param getReach meters from the camera to the last plant that map needs, 0 for none of them
 */
export default function throwShadows({near, far, first, within}: ForestGroup, getReach: (kind: 'near' | 'far', shadowCamera: any) => number): void {
	// stones have one mesh for both
	for (const [mesh, kind] of (far === near ? [[near, 'near']] : [[near, 'near'], [far, 'far']]) as [any, 'near' | 'far'][]) {
		const {geometry} = mesh;
		// the online parts may be a version older than this game
		const start = first?.[kind] ?? 0;
		// `installDrawParts` starts there. Without that nothing is apart and all starts at 0
		const parts = start > 0 ? geometry.userData.parts = {firstInstance: start} : null;
		let seen = 0;

		mesh.onBeforeShadow = (_renderer: any, _object: any, _camera: any, shadowCamera: any): void => {
			const reach = getReach(kind, shadowCamera);
			const nearer = reach > 0 ? within(reach) : null;
			const unseen = nearer?.unseen?.[kind] ?? 0;

			seen = geometry.instanceCount;
			geometry.instanceCount = nearer ? Math.min(seen, nearer[kind]) + unseen : 0;

			if (parts) {
				parts.firstInstance = start - unseen;
			}
		};
		mesh.onAfterShadow = (): void => {
			geometry.instanceCount = seen;

			if (parts) {
				parts.firstInstance = start;
			}
		};
	}
}
