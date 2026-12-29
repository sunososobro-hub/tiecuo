// A line on the screen when the ground is flat for a reason other than the land being flat
export default function showTerrainNotice(text: string): void {
	let element = document.getElementById('terrain-notice');

	if (!element) {
		element = document.createElement('div');
		element.id = 'terrain-notice';
		element.style.cssText = 'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:1000;max-width:90vw;' +
			'padding:6px 12px;border-radius:8px;background:#b3261e;color:#fff;font:14px sans-serif;pointer-events:none';
		document.body.appendChild(element);
	}

	element.textContent = text;
	element.hidden = text === '';
}
