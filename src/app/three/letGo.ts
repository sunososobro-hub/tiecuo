/**
 * For a mesh that never comes back. three.js holds on to everything it has drawn until the material goes, and ours are shared by many:
 * the vertices of rooms and tiles long left behind stayed, a hundred megabytes in three minutes of walking (#593)
 */
export default function letGo(mesh: any): void {
	mesh.geometry.dispose();
	// the only word for it that three.js listens to on a mesh
	mesh.dispatchEvent({type: 'dispose'});
}
