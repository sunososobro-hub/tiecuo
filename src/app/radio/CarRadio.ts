import {ArtHost} from "../ui/components/screens/Menu/reservedArt";
import {createRadio, getRadioGain, nextStop} from "../../lib/game/radio";
import {RadioSongs, Song} from "../../lib/game/radioSongs";
import getActionDock from "../world/story/ActionDock";
import {getRadioChoice, setRadioChoice} from "./radioChoice";
import styles from './CarRadio.scss';

// The radio of every vehicle one drives (#565): the owner's songs, streamed from R2 one at a time and only while they are heard.
// They go through the game's own volume and mute button, like the engine

/** With the dead close behind, a share of what the knob says: about as quiet as it was before the radio was turned up (#597) */
const Ducked = 0.12;
/** Seconds */
const Fade = 0.3;
const TitleSeconds = 6;
/** A song that has not begun by then is passed over */
const LoadWait = 20;
/** After this many songs in a row that cannot be had the radio stays quiet for a while */
const MaxFailures = 3;
const RetryAfter = 60;

const now = (): number => Date.now() / 1000;

export default class CarRadio {
	private readonly station = createRadio(RadioSongs, 'tiecuo');
	private player: HTMLAudioElement = null;
	private gain: GainNode = null;
	private song: Song = null;
	/** The song on the player is heard, not still on its way */
	private isHeard: boolean = false;
	private loadedAt: number = 0;
	private failures: number = 0;
	private quietUntil: number = 0;
	/** The browser wants a tap before it plays anything */
	private needsTap: boolean = false;
	private isRiding: boolean = false;
	private level: number = 0;
	private stopTimer: number = 0;
	private titleTimer: number = 0;
	private title: HTMLElement = null;

	public constructor(private readonly getGraph: () => {context: AudioContext; out: AudioNode}) {
		// no frames are drawn in a hidden tab, so nothing else would stop it; the next frame begins it again
		document.addEventListener('visibilitychange', () => {
			if (document.hidden) {
				this.stop(true);
			}
		});

		for (const type of ['pointerup', 'touchend', 'keydown']) {
			window.addEventListener(type, () => {
				if (this.needsTap && this.song) {
					this.needsTap = false;
					this.loadedAt = now();
					this.play(this.song);
				}
			}, {capture: true, passive: true});
		}
	}

	/** Every frame. `isRiding`: someone alive sits in a vehicle. `isInDanger`: what is behind them must be heard */
	public update(isRiding: boolean, isInDanger: boolean): void {
		const {isOn, knob} = getRadioChoice();

		if (isRiding) {
			getActionDock().show('T', isOn ? '關電台' : '開電台', () => {
				// switching it on is asking for another try
				this.quietUntil = 0;
				setRadioChoice({isOn: !getRadioChoice().isOn});
			});
			getActionDock().show('P', isOn ? `電台音量 ${Math.round(knob * 100)}%` : null, () => {
				setRadioChoice({knob: nextStop(getRadioChoice().knob)});
			});
		} else if (this.isRiding) {
			getActionDock().hide('T');
			getActionDock().hide('P');
		}

		this.isRiding = isRiding;

		if (!isRiding || !isOn || document.hidden) {
			this.stop(false);

			return;
		}

		if (!this.song) {
			if (now() >= this.quietUntil) {
				this.start();
			}

			return;
		}

		if (!this.isHeard && !this.needsTap && now() - this.loadedAt > LoadWait) {
			this.fail();

			return;
		}

		this.turn(this.isHeard ? getRadioGain(knob) * (isInDanger ? Ducked : 1) : 0);
	}

	/** Fades to a loudness; asked every frame */
	private turn(level: number): void {
		if (level !== this.level) {
			this.level = level;
			this.gain.gain.setTargetAtTime(level, this.gain.context.currentTime, Fade / 3);
		}
	}

	private create(context: AudioContext, out: AudioNode): void {
		const player = new Audio();

		// without it the sound of another host comes out silent here
		player.crossOrigin = 'anonymous';
		player.preload = 'auto';
		player.addEventListener('loadedmetadata', () => {
			if (this.song) {
				const {song, offset} = this.station.at(now());

				// loading took time, and the station went on
				if (song === this.song && offset > 1) {
					player.currentTime = Math.min(offset, Math.max(0, player.duration - 1));
				}
			}
		});
		player.addEventListener('playing', () => {
			if (this.song && !this.isHeard) {
				this.isHeard = true;
				this.failures = 0;
				this.showTitle(this.song.title);
			}
		});
		player.addEventListener('ended', () => this.song && this.next());
		player.addEventListener('error', () => this.song && this.fail());

		this.player = player;
		this.gain = context.createGain();
		this.gain.gain.value = 0;
		context.createMediaElementSource(player).connect(this.gain).connect(out);
	}

	private start(): void {
		const graph = this.getGraph();

		// before the first tap there is no sound at all
		if (!graph) {
			return;
		}

		if (!this.player) {
			this.create(graph.context, graph.out);
		}

		window.clearTimeout(this.stopTimer);
		this.song = this.station.at(now()).song;
		this.isHeard = false;
		this.needsTap = false;
		this.loadedAt = now();
		this.player.src = `${ArtHost}radio/${this.song.file}`;
		this.play(this.song);
	}

	private play(song: Song): void {
		this.player.play().catch((e: Error) => {
			// a file that is not there says so with `error`, and a stop in the middle of loading is no failure
			if (this.song === song && e.name === 'NotAllowedError') {
				this.needsTap = true;
			}
		});
	}

	/** On to the next song, wherever the station's clock is */
	private next(): void {
		if (this.station.at(now()).song === this.song) {
			this.station.skip(now());
		}

		this.song = null;
	}

	private fail(): void {
		this.next();
		this.unload();

		if (++this.failures >= MaxFailures) {
			this.failures = 0;
			this.quietUntil = now() + RetryAfter;
		}
	}

	private stop(isAtOnce: boolean): void {
		if (!this.song) {
			return;
		}

		this.song = null;
		this.needsTap = false;
		this.turn(0);
		this.hideTitle();
		window.clearTimeout(this.stopTimer);

		if (isAtOnce) {
			this.unload();
		} else {
			this.stopTimer = window.setTimeout(() => this.unload(), Fade * 1000);
		}
	}

	/** Ends the download too */
	private unload(): void {
		this.player.pause();
		this.player.removeAttribute('src');
		this.player.load();
	}

	private showTitle(name: string): void {
		if (!this.title) {
			this.title = document.createElement('div');
			this.title.className = styles.title;
			this.title.dataset.radio = '';
			document.body.appendChild(this.title);
		}

		const hasKeys = !window.matchMedia('(pointer: coarse)').matches;
		const hint = document.createElement('small');

		hint.textContent = '按 T 關電台，P 調音量';
		this.title.replaceChildren(`♪ ${name}`, ...(hasKeys ? [hint] : []));
		this.title.classList.add(styles['title--shown']);
		window.clearTimeout(this.titleTimer);
		this.titleTimer = window.setTimeout(() => this.hideTitle(), TitleSeconds * 1000);
	}

	private hideTitle(): void {
		this.title?.classList.remove(styles['title--shown']);
	}
}
