// The colour grade of config.json (#520) as numbers of the shaders: partmoor's `film` takes these in place of plain
// numbers, so a config that comes late, or another look, shows without building the shaders again
import {renderGroup, uniform} from 'three/tsl';
import {Film} from "~/lib/game/tuning";

const value = (n: number): any => uniform(n).setGroup(renderGroup);

export function createFilm(): {film: Record<string, any>; update: () => void} {
	const film = {
		saturation: value(Film.saturation),
		curve: value(Film.curve),
		shadows: Film.shadows.map(value),
		highlights: Film.highlights.map(value)
	};

	return {
		film,
		update(): void {
			film.saturation.value = Film.saturation;
			film.curve.value = Film.curve;
			film.shadows.forEach((u, i) => u.value = Film.shadows[i]);
			film.highlights.forEach((u, i) => u.value = Film.highlights[i]);
		}
	};
}
