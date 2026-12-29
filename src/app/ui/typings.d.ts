declare module "*.scss" {
	const styles: { [className: string]: string };
	export default styles;
}

declare const COMMIT_SHA: string;
declare const LANDMARK_KEY: string;
declare const COMMIT_BRANCH: string;
declare const VERSION: string;
declare const BUILD_DATE: string;
declare const GAME_NAME: string;
declare const TITLE_SIGN: {text: string; glyphs: Record<string, {d: string}>; fill: string; edge: string; line: string; image: string};