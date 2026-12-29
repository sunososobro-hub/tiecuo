import React, {useEffect} from "react";
import styles from './ModalPanel.scss';
import PanelCloseButton from "~/app/ui/components/PanelCloseButton";
import {covers} from "~/app/framePace";

const ModalPanel: React.FC<{
	title: string;
	onClose: () => void;
	children: React.ReactNode;
}> = (
	{
		title,
		onClose,
		children
	}
) => {
	// a phone draws the town behind it less often (#843)
	useEffect(() => {
		const me = {};

		covers.set(me, 'part');

		return () => covers.set(me, null);
	}, []);

	return (
		<div className={styles.modal}>
			<div className={styles.modal__close}>
				<PanelCloseButton onClick={onClose}/>
			</div>
			<div className={styles.modal__header}>{title}</div>
			<div className={styles.modal__body}>{children}</div>
		</div>
	);
}

export default React.memo(ModalPanel);