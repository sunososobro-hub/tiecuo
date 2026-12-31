import * as fs from 'fs';

// A tag the decoder has no type for is dropped with only a warning, so the rules would never hear of it (#1018)
test('the decoder reads every tag the harbour layer carries', () => {
	const profile = fs.readFileSync('tools/map/profile.py', 'utf8');
	const layer = profile.slice(profile.indexOf('features.polygon("harbour")'), profile.indexOf('76 m: the quay'));
	const written = Array.from(layer.matchAll(/setAttr\("(\w+)"/g), match => match[1]);
	const provider = fs.readFileSync('src/lib/tile-processing/vector/providers/PBFVectorFeatureProvider.ts', 'utf8');

	expect(written).toEqual(expect.arrayContaining(['type', 'harbourType', 'surface']));
	expect(written.filter(key => !new RegExp(`^\\t${key}: TagTypes\\.`, 'm').test(provider))).toEqual([]);
});
