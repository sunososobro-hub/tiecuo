export type MarksQuality = 'high' | 'low' | 'off';

/** Phones get the small picture, those with little memory none until a real one has been measured (#1337). `?marks=low` asks for one all the same */
export default function getMarksQuality(search: string, isOnPhone: boolean, isWeak: boolean): MarksQuality {
	const asked = new URLSearchParams(search).get('marks');

	return asked === 'high' || asked === 'low' || asked === 'off' ? asked : isWeak ? 'off' : isOnPhone ? 'low' : 'high';
}
