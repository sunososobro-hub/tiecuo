import React, {useEffect} from "react";
import LoadingScreen from "~/app/ui/components/screens/LoadingScreen";
import MenuScreen from "~/app/ui/components/screens/Menu";
import MainScreen from "~/app/ui/components/screens/MainScreen";
import FullscreenButton from "~/app/ui/components/FullscreenButton";
import './styles/root.scss';

const Root: React.FC = () => {
	useEffect(() => {
		const match = window.matchMedia("(prefers-color-scheme: dark)");

		const setColorTheme = (theme: 'light' | 'dark'): void => {
			if (theme === 'dark') {
				document.body.className = 'darkTheme';
			} else {
				document.body.className = 'lightTheme';
			}
		}

		const themeListener = (): void => {
			setColorTheme(match.matches ? 'dark' : 'light');
		};
		themeListener();

		match.addEventListener('change', themeListener);

		return () => {
			match.removeEventListener('change', themeListener);
		}
	}, []);

	return <>
		<MainScreen/>
		<LoadingScreen/>
		<MenuScreen/>
		<FullscreenButton/>
	</>;
}

export default Root;