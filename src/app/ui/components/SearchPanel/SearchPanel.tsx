import React, {useCallback, useContext, useEffect, useState} from "react";
import {IoSearch} from "react-icons/io5";
import {useRecoilValue} from "recoil";
import {AtomsContext} from "~/app/ui/UI";
import Config from "~/app/Config";
import SearchBar from "~/app/ui/components/SearchPanel/SearchBar";
import SearchResults from "~/app/ui/components/SearchPanel/SearchResults";
import styles from './SearchPanel.scss';
import findLatLon from "~/app/ui/components/SearchPanel/findLatLon";
import searchPlaces, {Place} from "~/app/ui/components/SearchPanel/searchPlaces";

async function searchByText(text: string): Promise<Place[]> {
	text = text.trim();

	const results: Place[] = [];

	if (text.length === 0) {
		return results;
	}

	// pasted as Google Maps shows them too, which the box in the gear's menu took (#1084)
	const latLonMatch = findLatLon(text);

	if (latLonMatch) {
		const [lat, lon] = latLonMatch;
		const name = `${lat}, ${lon}`;

		results.push({
			id: name,
			lat,
			lon,
			name,
			type: 'coordinates'
		});
	}

	if (!Config.NominatimEnabled) {
		return results;
	}

	try {
		results.push(...await searchPlaces(text));
	} catch (e) {
		console.error(e);
	}

	return results;
}

const SearchPanel: React.FC = () => {
	const [currentResults, setCurrentResults] = useState<Place[]>([]);
	// Walking on a phone the bar is only a button until asked for (SearchPanel.scss)
	const [isOpen, setIsOpen] = useState<boolean>(false);
	const walkState = useRecoilValue(useContext(AtomsContext).walkState);
	useEffect(() => setIsOpen(false), [walkState]);
	const searchCallback = useCallback((value: string): void => {
		searchByText(value).then(r => {
			setCurrentResults(r);
		});
	}, []);
	const resetCallback = useCallback(() => {
		setCurrentResults([]);
	}, []);

	// The panels under the list step aside while it is open (common to them: the `search-open` class)
	useEffect(() => {
		document.body.classList.toggle('search-open', currentResults.length > 0);
		return () => document.body.classList.remove('search-open');
	}, [currentResults]);

	return (
		<div className={styles.search + (isOpen ? ' ' + styles['search--open'] : '')}>
			<button data-stat='search-open' className={styles.search__button} aria-label='搜尋地點' onClick={(): void => setIsOpen(true)}><IoSearch size={22}/></button>
			<SearchBar search={searchCallback} reset={resetCallback}/>
			{currentResults.length > 0 && <SearchResults list={currentResults} onSelect={resetCallback}/>}
		</div>
	);
}

export default React.memo(SearchPanel);
