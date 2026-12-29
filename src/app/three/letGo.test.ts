import letGo from "./letGo";

test('three.js is told that both the vertices and the mesh are gone, but not the material that others share', () => {
	const heard: string[] = [];

	letGo({
		geometry: {dispose: () => heard.push('geometry')},
		material: {dispose: () => heard.push('material')},
		dispatchEvent: ({type}: {type: string}) => heard.push(`mesh ${type}`)
	});
	expect(heard).toEqual(['geometry', 'mesh dispose']);
});
