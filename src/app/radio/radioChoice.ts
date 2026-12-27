import {DefaultRadioChoice, RadioChoice, readRadioChoice} from "../../lib/game/radio";

// Whether the car radio is on and how loud (#565), kept in this browser and shared by the car and the settings

const Key = 'tiecuo-radio';
let choice: RadioChoice = null;

export function getRadioChoice(): RadioChoice {
	if (!choice) {
		try {
			choice = readRadioChoice(localStorage.getItem(Key));
		} catch (e) {
			choice = {...DefaultRadioChoice};
		}
	}

	return choice;
}

export function setRadioChoice(change: Partial<RadioChoice>): void {
	choice = {...getRadioChoice(), ...change};

	try {
		localStorage.setItem(Key, JSON.stringify(choice));
	} catch (e) {
		// not allowed: it holds until the page is closed
	}
}
