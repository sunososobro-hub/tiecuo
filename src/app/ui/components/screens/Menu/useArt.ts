import {useEffect, useState} from 'react';
import {findArt, Probe} from './reservedArt';

// null until it is known where the picture comes from
const useArt = (file: string, shipped?: string): string => {
	const [url, setUrl] = useState<string>(null);

	useEffect(() => file ? findArt(file, setUrl, () => new Image() as unknown as Probe, shipped) : undefined,
		[file, shipped]);

	return url;
};

export default useArt;
