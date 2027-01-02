import {SystemType} from "./systemList";
import Menu from "./menu/menuState";
import {part} from "./playStats";
import ResourceLoader, {ResourceJSON} from "./world/ResourceLoader";
import ModelLibrary from "./world/ModelLibrary";
import {fetchPeopleAhead, loadPeopleFiles} from "./world/people/PeopleLoader";
import resourcesList from "../resources/resources.json";

async function loadEngine(): Promise<SystemType> {
	return (await import('./three/ThreeRenderSystem')).default;
}

/** Behind the home page everything is fetched, the people too */
function loadPeople(): void {
	loadPeopleFiles((share: number) => Menu.report('people', share))
		.then(() => part('models'))
		.then(() => {
			// not awaited: nothing waits for these
			fetchPeopleAhead(Boolean((navigator as {connection?: {saveData?: boolean}}).connection?.saveData))
				.catch(e => console.warn('The neighbours are fetched on entering instead', e));
		})
		.catch(e => {
			console.warn('No people: the model library is not available', e);
			Menu.report('people', 1);
		});
}

/**
 * Everything the game cannot be put together without
 * @returns the engine, which draws it
 */
export default async function loadGame(onProgress: (share: number) => void): Promise<SystemType> {
	ResourceLoader.addFromJSON(resourcesList as ResourceJSON);
	ModelLibrary.connect();

	if (Menu.open) {
		loadPeople();
	}

	const [, engine] = await Promise.all([
		ResourceLoader.loadEssentials((progress: number) => {
			onProgress(progress);
			Menu.report('textures', progress);
		}).then(() => part('textures')),
		loadEngine().then(type => {
			part('engine');
			Menu.report('engine', 1);

			return type;
		})
	]);

	return engine;
}
