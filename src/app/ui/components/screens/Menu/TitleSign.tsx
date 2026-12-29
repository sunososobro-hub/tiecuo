// The sign at the top of the home page (#767): the name of the game drawn by partmoor's titlesign, or, when
// `title.image` of config.json names one, a picture of its own from the reserved art (reservedArt.ts).
import React, {useEffect, useRef} from 'react';
import '../../../../../../partmoor/titlesign.js';
import useArt from './useArt';

// put here when the site is built: read once, it holds the outlines
const Title = TITLE_SIGN;

const Drawn: React.FC<{className: string}> = ({className}) => {
	const box = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const {text, glyphs, fill, edge, line} = Title;
		const sign = Partmoor.createTitleSign({text, glyphs, fill, edge, line, parent: box.current});

		return () => sign.remove();
	}, []);

	return <div ref={box} className={className}/>;
};

const Picture: React.FC<{className: string}> = ({className}) => {
	const picture = useArt(Title.image);

	return picture ? <img className={className} src={picture} alt={GAME_NAME} draggable={false}/> : null;
};

const TitleSign: React.FC<{className: string}> = ({className}) => Title.image
	? <Picture className={className}/> : <Drawn className={className}/>;

export default TitleSign;
