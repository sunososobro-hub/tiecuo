// Where the walking thumb is, drawn under it: phones have no other sign of where the stick began or when it runs

/** The knob stays within reach of the run distance, however far the thumb goes. Screen pixels from the start point */
export function getKnobOffset(dx: number, dy: number, reach: number): [number, number] {
	const length = Math.hypot(dx, dy);
	const scale = length > reach ? reach / length : 1;

	return [dx * scale, dy * scale];
}

const KnobRadius = 22;

export default class StickRing {
	private ring: HTMLDivElement = null;
	private knob: HTMLDivElement = null;

	public constructor(private readonly radius: number, private readonly reach: number) {}

	/** No touch hides it. The elements are made at the first one, so a computer never has them */
	public update(touch: {x: number; y: number; startX: number; startY: number} | null, isRunning: boolean): void {
		if (!touch) {
			if (this.ring) {
				this.ring.hidden = true;
			}

			return;
		}

		if (!this.ring) {
			this.ring = this.createCircle(this.radius, 'border:2px solid;');
			this.knob = this.createCircle(KnobRadius, 'background:rgba(255,255,255,.45);');
			this.knob.style.left = this.knob.style.top = `${this.radius - KnobRadius - 2}px`;
			this.ring.appendChild(this.knob);
			document.body.appendChild(this.ring);
		}

		const [dx, dy] = getKnobOffset(touch.x - touch.startX, touch.y - touch.startY, this.reach);

		this.ring.hidden = false;
		this.ring.style.left = `${touch.startX - this.radius}px`;
		this.ring.style.top = `${touch.startY - this.radius}px`;
		this.ring.style.borderColor = isRunning ? 'rgba(255,190,60,.9)' : 'rgba(255,255,255,.35)';
		this.knob.style.transform = `translate(${dx}px,${dy}px)`;
	}

	private createCircle(radius: number, style: string): HTMLDivElement {
		const circle = document.createElement('div');
		circle.style.cssText = 'position:absolute;box-sizing:border-box;border-radius:50%;pointer-events:none;' +
			`width:${radius * 2}px;height:${radius * 2}px;${style}`;

		// Above the map, below the panels, which are at 10
		if (style.startsWith('border')) {
			circle.style.position = 'fixed';
			circle.style.zIndex = '9';
		}

		return circle;
	}
}
