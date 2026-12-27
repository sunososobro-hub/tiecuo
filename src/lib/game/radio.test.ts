import {createRadio, DefaultRadioChoice, getRadioGain, nextStop, readRadioChoice, roundOrder} from "./radio";
import {RadioSongs} from "./radioSongs";

const songs = [100, 150, 200, 120, 80].map((seconds, i) => ({seconds, name: `song${i}`}));
const total = songs.reduce((sum, song) => sum + song.seconds, 0);

it('goes on while nobody listens', () => {
	const radio = createRadio(songs, 'a');
	const now = 1.8e9;
	const {song, offset} = radio.at(now);
	const step = Math.min(5, (song.seconds - offset) / 2);
	const later = radio.at(now + step);

	expect(later.song).toBe(song);
	expect(later.offset).toBeCloseTo(offset + step, 3);
});

it('is the same station for everyone at the same time', () => {
	expect(createRadio(songs, 'a').at(123456)).toEqual(createRadio(songs, 'a').at(123456));
});

it('plays every song once before any comes again', () => {
	const radio = createRadio(songs, 'a');

	for (let round = 0; round < 20; round++) {
		const heard = new Map<string, number>();

		for (let second = 0; second < total; second++) {
			const {name} = radio.at(round * total + second + 0.5).song;
			heard.set(name, (heard.get(name) ?? 0) + 1);
		}

		expect(Object.fromEntries(heard)).toEqual(Object.fromEntries(songs.map(song => [song.name, song.seconds])));
	}
});

it('mixes the order, and no song comes twice in a row', () => {
	const orders = Array.from({length: 300}, (_, round) => roundOrder(23, round, 'a'));

	expect(new Set(orders.map(String)).size).toBe(300);

	for (let i = 1; i < orders.length; i++) {
		expect(new Set(orders[i]).size).toBe(23);
		expect(orders[i][0]).not.toBe(orders[i - 1][22]);
	}
});

it('begins the next song when one is skipped, and goes on from there', () => {
	const radio = createRadio(songs, 'a');
	const heard = new Set<string>();

	for (let i = 0; i < songs.length; i++) {
		const before = radio.at(1000).song;
		heard.add(before.name);
		radio.skip(1000);
		const after = radio.at(1000);

		expect(after.song).not.toBe(before);
		expect(after.offset).toBeLessThan(0.1);
		expect(radio.at(1010).offset).toBeCloseTo(after.offset + 10, 3);
	}

	expect(heard.size).toBeGreaterThan(2);
});

it('keeps what the player chose', () => {
	expect(readRadioChoice(null)).toEqual(DefaultRadioChoice);
	expect(readRadioChoice('not json')).toEqual(DefaultRadioChoice);
	expect(readRadioChoice('{"knob":7}')).toEqual(DefaultRadioChoice);
	expect(readRadioChoice(JSON.stringify({isOn: false, knob: 0.4}))).toEqual({isOn: false, knob: 0.4});
	expect(readRadioChoice('{"isOn":false,"knob":0}')).toEqual({isOn: false, knob: 0});
});

it('is louder than before for all but those who had set it themselves (#597)', () => {
	const gain = (kept: string): number => getRadioGain(readRadioChoice(kept).knob);

	expect(gain('{"isOn":true,"volume":1}')).toBeGreaterThan(0.22 * 2);
	expect(gain('{"isOn":true,"volume":0.5}')).toBeCloseTo(0.11);
	expect(gain('{"isOn":true,"volume":0}')).toBe(0);
	expect(getRadioGain(1)).toBeGreaterThan(gain(null) * 1.5);
});

it('goes round quiet, middle and loud with the button in the car', () => {
	expect(nextStop(0.45)).toBe(DefaultRadioChoice.knob);
	expect(nextStop(DefaultRadioChoice.knob)).toBe(1);
	expect(nextStop(1)).toBe(0.45);
	expect(nextStop(0.6)).toBe(DefaultRadioChoice.knob);
});

it('has 23 songs, each file once', () => {
	expect(RadioSongs.length).toBe(23);
	expect(new Set(RadioSongs.map(song => song.file)).size).toBe(23);
	expect(RadioSongs.every(song => /^(pregame|track-\d\d[ab]?)\.mp3$/.test(song.file) && song.seconds > 60)).toBe(true);
});

it('knows the title of every song', () => {
	expect(RadioSongs.filter(song => !song.title).map(song => song.file)).toEqual([]);
});
