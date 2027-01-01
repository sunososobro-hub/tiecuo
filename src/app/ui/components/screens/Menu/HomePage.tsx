// The home page (#1284, partmoor#169), laid out and drawn by partmoor's homepage: what is on it, in what order, by what
// name and in which colours is "home" of src/resources/config.json. What a code name of a mode does is handed in by Menu.tsx.
// React puts the sign, the loading line and the credit into the boxes named there.
import React, {useImperativeHandle, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import classes from './Menu.scss';
import TitleSign from './TitleSign';
import useArt from './useArt';
import sideways from '~/app/sideways/sideways';
import config from '~/resources/config.json';

export interface HomeKeys {
	/** Up, down and Enter: the page above holds every key of the game, so it hands them on */
	key: (e: KeyboardEvent) => void;
}

interface Props {
	/** Without them only the picture and the sign are there */
	actions: Record<string, PartmoorHomeAction> | null;
	/** What lies in the boxes of the layout, by name */
	boxes: Record<string, React.ReactNode>;
}

const Layout = config.home as PartmoorHomeLayout;

const HomePage = React.forwardRef<HomeKeys, Props>(({actions, boxes}, ref) => {
	const box = useRef<HTMLDivElement>(null);
	const page = useRef<PartmoorHomePage>(null);
	const [slots, setSlots] = useState<Record<string, HTMLElement>>({});
	// the key visual is reserved, not MIT: src/resources/reserved (#328, #424)
	const image = useArt(Layout.background.image);
	const {background, title, colors} = Layout;
	const next = {
		layout: {
			...(actions ? Layout : {title, colors}),
			background: {...background, image},
			// only where a phone is held upright (#973), not on a tablet
			tagline: actions && sideways.isPhone ? Layout.tagline : undefined
		},
		actions: actions ?? {}
	};

	useLayoutEffect(() => {
		page.current = Partmoor.createHomePage({...next, parent: box.current, list: Partmoor.createModeList, keyboard: false});
		setSlots(Object.fromEntries(['title', ...Object.keys(boxes)].map(name => [name, page.current.slot(name)])));

		return (): void => page.current.destroy();
	}, []);

	useLayoutEffect((): void => page.current.update(next));

	useImperativeHandle(ref, () => ({
		key: (e: KeyboardEvent): void => {
			page.current?.key(e);
		}
	}), []);

	return <>
		<div ref={box} className={classes.page}/>
		{slots.title && createPortal(<TitleSign className={classes.sign}/>, slots.title)}
		{Object.entries(boxes).map(([name, node]) => slots[name] && createPortal(node, slots[name], name))}
	</>;
});

HomePage.displayName = 'HomePage';

export default HomePage;
