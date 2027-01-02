import * as fs from 'fs';
import * as path from 'path';

// One key does one thing in every way of playing (#1260). A new key gets its line here.

/** `cover`: the garden's loading cover, which takes its keys from everyone else */
type Mode = 'survival' | 'relax' | 'infect' | 'swim' | 'drive' | 'fly' | 'map' | 'cover' | 'run' | 'freeway';

const Foot: Mode[] = ['survival', 'relax', 'infect'];
const Alive: Mode[] = ['survival', 'relax'];
const Anywhere: Mode[] = [...Foot, 'swim', 'drive', 'fly', 'map'];
const Story: Mode[] = ['survival'];
const Dead: Mode[] = ['infect'];

/** [key, what it does, when, the files that listen for it under app/] */
const Keys: [string, string, Mode[], string[]][] = [
	['KeyW', 'forward', Anywhere, ['controls/FreeControlsNavigator.ts', 'controls/GroundControlsNavigator.ts']],
	['KeyA', 'left', Anywhere, ['controls/FreeControlsNavigator.ts', 'controls/GroundControlsNavigator.ts']],
	['KeyS', 'back', Anywhere, ['controls/FreeControlsNavigator.ts', 'controls/GroundControlsNavigator.ts']],
	['KeyD', 'right', Anywhere, ['controls/FreeControlsNavigator.ts', 'controls/GroundControlsNavigator.ts']],
	['KeyQ', 'down', ['swim', 'fly'], ['controls/FreeControlsNavigator.ts', 'controls/snorkel.ts']],
	['KeyQ', 'turn the map', ['map'], ['controls/GroundControlsNavigator.ts']],
	['KeyQ', 'get unstuck', Dead, ['world/infection/Unstuck.ts']],
	['KeyE', 'up', ['swim', 'fly'], ['controls/FreeControlsNavigator.ts', 'controls/snorkel.ts']],
	['KeyE', 'turn the map', ['map'], ['controls/GroundControlsNavigator.ts']],
	['KeyE', 'open, get in and out', [...Foot, 'drive'], ['world/story/Interact.ts']],
	['KeyE', 'back out of the garden', ['cover'], ['three/gardenCover.ts']],
	['KeyC', 'crouch', [...Foot, 'fly'], ['controls/FreeControlsNavigator.ts', 'systems/PhoneHudSystem.ts']],
	['KeyR', 'tilt the map', ['map'], ['controls/GroundControlsNavigator.ts']],
	['KeyR', 'reload', Story, ['world/story/StoryView.ts']],
	['KeyR', 'from the start again', ['run'], ['world/run/RunPlay.ts']],
	['KeyR', 'hunter eye', Dead, ['world/infection/HunterEye.ts']],
	['KeyV', 'tilt the map', ['map'], ['controls/GroundControlsNavigator.ts']],
	['KeyV', 'change view', [...Foot, 'swim', 'drive', 'fly'], ['controls/FreeControlsNavigator.ts', 'systems/RideSystem.ts']],
	['KeyK', 'flash the headlights on the motorway', ['freeway'], ['world/freeway/FreewayPlay.ts']],
	['KeyR', 'drive the motorway again', ['freeway'], ['world/freeway/FreewayPlay.ts']],
	['KeyF', 'fly and land', Anywhere, ['systems/ControlsSystem.ts']],
	['KeyM', 'mute', [...Alive, 'swim', 'drive'], ['controls/WalkSounds.ts']],
	['KeyM', 'island map', Dead, ['ui/infection/IslandMap.ts']],
	['Period', 'small map', Anywhere, ['ui/components/Minimap/Minimap.tsx']],
	['Comma', 'big map', Anywhere, ['ui/components/Minimap/Minimap.tsx']],
	['KeyB', 'call the vehicle', Alive, ['systems/RideSystem.ts']],
	['Slash', 'search', Anywhere, ['ui/components/SearchPanel/SearchBar.tsx']],
	['Backquote', 'frame meter', Anywhere, ['FrameMeter.ts']],
	['Backslash', 'copy the frame record', Anywhere, ['FrameMeter.ts']],
	['KeyK', 'push', Story, ['world/story/StoryView.ts']],
	['KeyX', 'change weapon', Story, ['world/story/StoryView.ts']],
	['KeyG', 'eat', Story, ['world/story/StoryView.ts']],
	['KeyG', 'go to a place of the island', ['relax'], ['three/islandPlay.ts']],
	['KeyG', 'choose another way', ['run'], ['world/run/RunPlay.ts']],
	['KeyG', 'climb', Dead, ['world/infection/ZombieMoves.ts']],
	['KeyH', 'go home', Story, ['world/story/StoryView.ts']],
	['KeyH', 'leap', Dead, ['world/infection/Leap.ts']],
	['KeyJ', 'search the house', Story, ['world/story/StoryView.ts']],
	['KeyJ', 'search for the hidden', Dead, ['world/infection/Hiders.ts']],
	['KeyI', 'help in the bends off and on', ['drive'], ['world/story/RideHint.ts']],
	['KeyI', 'look at an arm', Story, ['systems/PeopleSystem.ts']],
	['KeyL', 'light', Story, ['systems/PeopleSystem.ts']],
	['KeyN', 'board up', Story, ['systems/PeopleSystem.ts']],
	['KeyZ', 'take out a weapon', Story, ['systems/PeopleSystem.ts']],
	['KeyZ', 'climb down', Dead, ['world/infection/ZombieMoves.ts']],
	['KeyO', 'empty house', Story, ['systems/PeopleSystem.ts']],
	['KeyU', 'treat a wound', Story, ['systems/PeopleSystem.ts']],
	['Ctrl+KeyU', 'hide the panels', Anywhere, ['ui/components/screens/MainScreen/MainScreen.tsx']],
	['KeyT', 'radio', ['drive'], ['radio/CarRadio.ts']],
	['KeyT', 'tongue', Dead, ['world/infection/Tongue.ts']],
	['KeyP', 'radio volume', ['drive'], ['radio/CarRadio.ts']],
	['Ctrl+KeyP', 'load the tiles again', Anywhere, ['systems/TileSystem.ts']],
	['KeyY', 'hunter ears', Dead, ['world/infection/HunterEars.ts']]
];

/** How a key is written where it is listened for: its code, or the letter of a button of the dock */
const Patterns = [
	/'(Key[A-Z]|Period|Comma|Slash|Backquote|Backslash)'/g,
	/(?:show|showAction)\('([A-Z])'/g
];

function listFiles(folder: string): string[] {
	return fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
		const file = path.join(folder, entry.name);

		if (entry.isDirectory()) {
			return listFiles(file);
		}

		return /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) ? [file] : [];
	});
}

const listened = (): Set<string> => new Set(listFiles(__dirname).flatMap(file => {
	const source = fs.readFileSync(file, 'utf8');
	const name = path.relative(__dirname, file).replace(/\\/g, '/');

	return Patterns.flatMap(pattern => Array.from(source.matchAll(pattern),
		([, key]) => `${key.length === 1 ? 'Key' + key : key} ${name}`));
}));

describe('one key, one thing', () => {
	it('gives no key two things in the same way of playing', () => {
		const clashes = Keys.flatMap(([key, what, modes], i) => Keys.slice(i + 1)
			.filter(([other, , others]) => other === key && others.some(mode => modes.includes(mode)))
			.map(([, second]) => `${key}: ${what} / ${second}`));

		expect(clashes).toEqual([]);
	});

	it('lists every key the game listens for', () => {
		const listed = new Set(Keys.flatMap(([key, , , files]) => files.map(file => `${key.replace('Ctrl+', '')} ${file}`)));

		expect([...listened()].filter(use => !listed.has(use))).toEqual([]);
		expect([...listed].filter(use => !listened().has(use))).toEqual([]);
	});
});
