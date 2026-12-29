import '../../../../partmoor/buttons.js';
import {describeTutorial, Tutorial} from "../../../lib/game/tutorial";
import {pressed} from '~/app/playStats';

// 自己寫 tutorial：caption 是定時字幕；這裡要停到做到為止、有跳過鈕、要按的那顆亮一圈
const Style = `
.story-lesson{position:fixed;z-index:35;left:50%;top:calc(env(safe-area-inset-top, 0px) + 68px);transform:translateX(-50%);display:flex;align-items:center;gap:10px;
width:max-content;max-width:min(520px, 70vw);box-sizing:border-box;padding:6px 8px 6px 14px;border-radius:12px;background:rgba(16,14,11,.86);color:#f3ead8;font:700 15px/1.45 system-ui,sans-serif;pointer-events:none}
.story-lesson button{pointer-events:auto;touch-action:none;white-space:nowrap;min-height:40px;padding:0 12px;border:1px solid #fff7;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer}
html[data-lesson='fire'] button[data-action='fire']{animation:story-lesson 1s ease-in-out infinite alternate}
@keyframes story-lesson{from{box-shadow:0 0 0 2px #ffd23a}to{box-shadow:0 0 0 9px #ffd23a55}}
`;

/** One sentence at the top, the button to press ringed, and a way to skip */
export default class TutorialHud {
	private readonly style = document.createElement('style');
	private readonly box = document.createElement('div');
	private readonly line = document.createElement('span');
	private readonly isTouch = window.matchMedia('(pointer: coarse)').matches;
	private readonly onKey = (e: KeyboardEvent): void => {
		if (e.code === 'Enter' && !e.repeat && !this.box.hidden) {
			e.preventDefault();
			pressed('tutorial-skip');
			this.onSkip();
		}
	};

	public constructor(private readonly onSkip: () => void) {
		const skip = document.createElement('button');

		this.style.textContent = Style;
		this.box.className = 'story-lesson';
		this.box.setAttribute('role', 'status');
		skip.type = 'button';
		skip.textContent = this.isTouch ? '跳過' : '跳過（Enter）';
		Partmoor.guardTouch([skip], {during: 'walking'});
		Partmoor.press(skip, {up: () => {
			pressed('tutorial-skip');
			this.onSkip();
		}});
		window.addEventListener('keydown', this.onKey);
		this.box.append(this.line, skip);
		document.head.append(this.style);
		document.body.append(this.box);
		this.hide();
	}

	public show(tutorial: Tutorial): void {
		const text = describeTutorial(tutorial, this.isTouch);

		if (this.line.textContent !== text) {
			this.line.textContent = text;
		}

		this.box.style.display = 'flex';
		this.box.hidden = false;
		document.documentElement.dataset.lesson = tutorial.step;
	}

	public hide(): void {
		this.box.style.display = 'none';
		this.box.hidden = true;
		delete document.documentElement.dataset.lesson;
	}

	public destroy(): void {
		this.hide();
		window.removeEventListener('keydown', this.onKey);
		this.box.remove();
		this.style.remove();
	}
}
