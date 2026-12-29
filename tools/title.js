// The name of the game, from `title` of src/resources/config.json: the one place it is written (#767).
// The outlines of its characters are taken from the brush font Yuji Boku (SIL OFL 1.1) when the site is built,
// so no font is loaded by the page; a character the font does not have stops the build.
const fs = require('fs');
const path = require('path');
const fontkit = require('fontkit');

const Files = path.join(path.dirname(require.resolve('@fontsource/yuji-boku/package.json')), 'files');

function outlines(text) {
	const fonts = fs.readdirSync(Files).filter(file => file.endsWith('-400-normal.woff2'))
		.map(file => fontkit.openSync(path.join(Files, file)));
	const glyphs = {};
	const missing = [];

	for (const char of new Set(text.replace(/\s/g, ''))) {
		const code = char.codePointAt(0);
		const font = fonts.find(one => one.hasGlyphForCodePoint(code));

		if (!font) {
			missing.push(char);
			continue;
		}

		// into partmoor's box of 1000 x 1000, y down, the baseline at 880
		const glyph = font.glyphForCodePoint(code);
		const scale = 1000 / font.unitsPerEm;
		const d = glyph.path.scale(scale, -scale).translate((1000 - glyph.advanceWidth * scale) / 2, 880).toSVG();

		glyphs[char] = {d: d.replace(/-?\d+\.\d+/g, number => String(Math.round(Number(number))))};
	}

	if (missing.length) {
		throw new Error(`title: the sign font Yuji Boku has no character ${missing.join(' ')}. ` +
			'Change `title` in src/resources/config.json, or give a picture of the sign in `title.image`.');
	}

	return glyphs;
}

function readTitle(title = require('../src/resources/config.json').title) {
	const zh = String(title?.zh ?? '').trim();
	const name = zh.replace(/\n/g, '');
	const length = [...name].length;

	if (length < 2 || length > 6) {
		throw new Error('title.zh in src/resources/config.json has to be 2 to 6 characters');
	}

	const {fill, edge, line, image = '', en = ''} = title;

	return {
		name,
		// for the tab of the browser and a shared link
		full: en ? `${name} ${en}` : name,
		sign: {text: zh, glyphs: image ? {} : outlines(zh), fill, edge, line, image}
	};
}

module.exports = {readTitle};
