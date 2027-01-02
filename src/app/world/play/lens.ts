// What one sees of a telescope from inside (#1194): the black around its round glass, the cross, and the name of what it is on

const Radius = 42;

export default function createLens(): {open(): void; close(): void; name(text: string): void} {
	const mask = document.createElement('div');
	const label = document.createElement('div');

	// under the buttons, which are at 30
	mask.style.cssText = 'position:fixed;inset:0;z-index:28;pointer-events:none;display:none;background:' +
		'linear-gradient(rgba(255,230,160,.5),rgba(255,230,160,.5)) 50% 50%/4.4vmin 1px no-repeat,' +
		'linear-gradient(rgba(255,230,160,.5),rgba(255,230,160,.5)) 50% 50%/1px 4.4vmin no-repeat,' +
		`radial-gradient(circle at 50% 50%,transparent ${Radius}vmin,#000 ${Radius + 1.2}vmin);`;
	label.style.cssText = `position:fixed;left:50%;bottom:calc(50% - ${Radius}vmin + 2.5vmin);transform:translateX(-50%);z-index:29;` +
		'padding:4px 12px;border-radius:12px;background:rgba(20,17,13,.8);color:#f6e7c8;font:600 15px sans-serif;white-space:nowrap;pointer-events:none;display:none;';
	document.body.append(mask, label);

	return {
		open: (): void => {
			mask.style.display = 'block';
		},
		close: (): void => {
			mask.style.display = label.style.display = 'none';
		},
		name: (text): void => {
			if (label.textContent !== text) {
				label.textContent = text;
				label.style.display = text ? 'block' : 'none';
			}
		}
	};
}
