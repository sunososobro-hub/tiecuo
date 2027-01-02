import React, {useContext, useState} from "react";
import {ActionsContext} from "~/app/ui/UI";
import {googleMapUrl} from "~/lib/game/whereabouts";

/** Opens the same place on Google's map in a tab of its own. Nothing of theirs is shown or fetched here */
const GoogleMapLink: React.FC<{className?: string}> = ({className}) => {
	const actions = useContext(ActionsContext);
	const find = (): string => {
		const view = actions.getStreetViewpoint();

		return view ? googleMapUrl(view) : '';
	};
	const [url, setUrl] = useState(find);

	if (!url) {
		return null;
	}

	return <a
		data-stat='map-google'
		className={className}
		href={url}
		target='_blank'
		rel='noopener noreferrer'
		// where one is now, should the game have gone on meanwhile
		onPointerDown={(): void => setUrl(find())}
		onFocus={(): void => setUrl(find())}
	>在 Google 地圖開啟</a>;
};

export default GoogleMapLink;
