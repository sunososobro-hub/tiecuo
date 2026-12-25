import React, {useCallback, useContext, useEffect, useState} from "react";
import {IoSearch} from "react-icons/io5";
import {useRecoilValue} from "recoil";
import {AtomsContext} from "~/app/ui/UI";
import Config from "~/app/Config";
import SearchBar from "~/app/ui/components/SearchPanel/SearchBar";
import SearchResults from "~/app/ui/components/SearchPanel/SearchResults";
import styles from './SearchPanel.scss';
import parseLatLon from "~/app/ui/components/SearchPanel/parseLatLon";

interface SearchResult {
	id: string;
	lat: number;
	lon: number;
	name: string;
	type: string;
}

async function searchByText(text: string): Promise<SearchResult[]> {
	text = text.trim();

	const results: SearchResult[] = [];

	if (text.length === 0) {
		return results;
	}

	const nominatimURL = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=jsonv2`;
	const latLonMatch = parseLatLon(text);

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

	let jsonResponse: any[] = [];

	if (!Config.NominatimEnabled) {
		return results;
	}

	try {
		const response = await fetch(nominatimURL, {
			method: 'GET'
		});
		jsonResponse = await response.json();
	} catch (e) {
		console.error(e);
	}

	for (let i = 0; i < Math.min(6, jsonResponse.length); i++) {
		const entry = jsonResponse[i];

		results.push({
			id: entry.place_id.toString(),
			lat: parseFloat(entry.lat),
			lon: parseFloat(entry.lon),
			name: entry.display_name,
			type: `${entry.type}, ${entry.category}`,
		});
	}

	return results;
}

const SearchPanel: React.FC = () => {
	const [currentResults, setCurrentResults] = useState<SearchResult[]>([]);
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
			<button className={styles.search__button} aria-label='搜尋地點' onClick={(): void => setIsOpen(true)}><IoSearch size={22}/></button>
			<SearchBar search={searchCallback} reset={resetCallback}/>
			{currentResults.length > 0 && <SearchResults list={currentResults} onSelect={resetCallback}/>}
		</div>
	);
}

export default React.memo(SearchPanel);
