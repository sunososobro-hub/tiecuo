// On a phone whose page stays upright the picture is turned (#607, src/app/sideways/turn.ts), and what the browser calls
// the width, the height and the notch is then something else. So styles read them from the variables in src/index.html.
// Written as usual (50vw, 100dvh, env(safe-area-inset-top)), in styles and in strings of the code alike; changed here.
module.exports = source => source
	.replace(/(?<![\w.#-])(\d*\.?\d+)([dsl]?v[wh])\b/g, (_, size, unit) => `calc(${size} * var(--${/^[dsl]/.test(unit) ? unit.replace(/^./, 'd').replace('dvw', 'vw') : unit}))`)
	.replace(/env\(safe-area-inset-(top|right|bottom|left)(?:,\s*0(?:px)?)?\)/g, 'var(--safe-$1)')
	.replace(/touch-action:\s*pan-y\b/g, 'touch-action: var(--pan-y)');
