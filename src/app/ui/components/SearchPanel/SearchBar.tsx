import {IoCloseOutline, IoSearch} from "react-icons/io5";
import React, {useEffect, useRef} from "react";
import styles from './SearchBar.scss';
import {pressed} from '~/app/playStats';

const SearchBar: React.FC<{
	search: (query: string) => void;
	reset: () => void;
}> = ({search, reset}) => {
	const inputRef = useRef<HTMLInputElement>(null);

	// Q goes to the box, unless a gun or the flight controls hold the mouse (Q goes down there)
	useEffect(() => {
		const onKey = (e: KeyboardEvent): void => {
			if (e.code === 'KeyQ' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey &&
				!document.pointerLockElement && !(e.target instanceof HTMLInputElement)) {
				e.preventDefault();
				inputRef.current.focus();
				pressed('search-open');
			}
		};
		window.addEventListener('keydown', onKey);

		return () => window.removeEventListener('keydown', onKey);
	}, []);

	return <div className={styles.searchBar}>
		<div className={styles.searchBar__leftIcon + ' ' + styles.icon}><IoSearch size={20}/></div>
		<input
			type={'text'}
			className={styles.searchBar__input}
			placeholder={window.matchMedia('(pointer: fine)').matches ? '搜尋地點 (Q)' : '搜尋地點'}
			ref={inputRef}
			onKeyPress={(e): void => {
				if (e.code === 'Enter') {
					const value = (e.target as HTMLInputElement).value;
					search(value);
				}
			}}
			onChange={(e): void => {
				// No autocomplete: Nominatim is asked only on Enter (#80). Clearing the box clears the list
				if ((e.target as HTMLInputElement).value.length === 0) {
					reset();
				}
			}}
		/>
		{inputRef.current && inputRef.current.value.length > 0 && (
			<div
				className={styles.icon}
				data-stat='search-clear'
				style={{cursor: 'pointer'}}
				onClick={(): void => {
					inputRef.current.value = '';
					reset();
				}}
			><IoCloseOutline size={28}/></div>
		)}
	</div>;
}

export default SearchBar;