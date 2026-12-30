/** One sentence that goes away by itself: the phone could not keep up with sixty frames (#1006) */
export default function showSmoothNotice(): void {
	const box = document.createElement('div');

	box.id = 'smooth-notice';
	box.setAttribute('role', 'status');
	box.style.cssText = "font:14px/1.6 system-ui,'PingFang TC','Noto Sans TC',sans-serif;color:#f3ead8;position:fixed;left:50%;" +
		'top:calc(env(safe-area-inset-top, 0px) + 8px);transform:translateX(-50%);z-index:99999;width:max-content;max-width:92vw;' +
		'box-sizing:border-box;padding:8px 12px;border-radius:10px;background:rgba(16,14,11,.88);pointer-events:none;';
	box.textContent = '手機跟不上 60 幀，先改回 30。想再試：設定裡把「流暢 60」關掉再打開。';
	document.body.appendChild(box);
	setTimeout(() => box.remove(), 8000);
}
