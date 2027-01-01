import * as fs from 'fs';
import getMapmoor from "~/lib/mapmoor";

// A tag the decoder has no type for is dropped with only a warning, so the rules would never hear of it (#1018)
test('the decoder reads every tag the harbour layer carries', () => {
	const profile = fs.readFileSync('tools/map/profile.py', 'utf8');
	const layer = profile.slice(profile.indexOf('features.polygon("harbour")'), profile.indexOf('76 m: the quay'));
	const written = Array.from(layer.matchAll(/setAttr\("(\w+)"/g), match => match[1]);
	expect(written).toEqual(expect.arrayContaining(['type', 'harbourType', 'surface']));
	expect(written.filter(key => (<Record<string, unknown>><unknown>(<any>getMapmoor()).vectorTileTagTypes)[key] === undefined)).toEqual([]);
});
