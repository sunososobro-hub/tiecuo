// The modes of the home page as one list (partmoor#158), drawn by partmoor's modelist: React only hands it the
// data and puts the foot of the column into its slot.
import React, {useImperativeHandle, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export interface ModeListKeys {
	/** Up, down and Enter: the page above holds every key of the game, so it hands them on */
	key: (e: KeyboardEvent) => void;
}

interface Props {
	className: string;
	items: PartmoorMode[];
	footer: React.ReactNode;
}

const ModeList = React.forwardRef<ModeListKeys, Props>(({className, items, footer}, ref) => {
	const box = useRef<HTMLDivElement>(null);
	const list = useRef<PartmoorModeList>(null);
	const [slot, setSlot] = useState<HTMLElement>(null);

	useLayoutEffect(() => {
		// the red of the start button from before
		list.current = Partmoor.createModeList({
			parent: box.current, items: [], selected: 'infect', keyboard: false, colors: {accent: '#b3261e'}
		});
		setSlot(list.current.footer);

		return (): void => list.current.destroy();
	}, []);

	useLayoutEffect((): void => list.current.update({items}));

	useImperativeHandle(ref, () => ({
		key: (e: KeyboardEvent): void => {
			list.current?.key(e);
		}
	}), []);

	return <div ref={box} className={className}>{slot && createPortal(footer, slot)}</div>;
});

ModeList.displayName = 'ModeList';

export default ModeList;
