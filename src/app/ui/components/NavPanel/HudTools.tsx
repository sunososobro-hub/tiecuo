import React, {useContext} from "react";
import {ActionsContext} from "~/app/ui/UI";
import {pressed} from "~/app/playStats";
import {getHudTools, HudTool} from "~/lib/game/hudTools";

/** The report's button listens for this: it stays where it was, to say how the sending went */
export const ShotEvent = 'tiecuo-shot';

/** The items of the gear's menu that had buttons of their own on the screen (#903) */
const HudTools: React.FC<{onDone: () => void}> = ({onDone}) => {
	const actions = useContext(ActionsContext);
	// WalkSounds' button: not drawn, but it is the one that knows
	const sound = document.querySelector<HTMLButtonElement>('.walk-mute:not([hidden])');
	const run: Record<HudTool, () => void> = {
		// counted by hand (#909); the sound button counts itself when clicked
		view: () => {
			pressed('view');
			actions.toggleThirdPerson();
		},
		sound: () => sound?.click(),
		shot: () => {
			pressed('shot-report');
			window.dispatchEvent(new Event(ShotEvent));
		}
	};

	return <>
		{getHudTools(
			document.body.classList.contains('walking'), sound ? sound.getAttribute('aria-pressed') === 'true' : null
		).map(({key, label}) => <button key={key} data-hud-tool={key} onClick={(): void => {
			onDone();
			run[key]();
		}}>{label}</button>)}
	</>;
};

export default HudTools;
