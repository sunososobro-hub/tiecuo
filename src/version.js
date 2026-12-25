// Version number in a corner of both pages; press it to see what changed. webpack fills in BUILD from git and src/changes.json.
(() => {
const BUILD = __BUILD__;
const style = document.createElement('style');
style.textContent = `.ver-btn{position:fixed;z-index:70;border:0;border-radius:6px;background:#1d2529b8;color:#f5f2ea;font:12px/1 system-ui,sans-serif;padding:7px 9px;cursor:pointer}
.ver-btn.ver-map{top:calc(76px + env(safe-area-inset-top));right:16px}
@media (max-height:480px) and (orientation:landscape){.ver-btn.ver-map{right:96px}}
.ver-box{position:fixed;z-index:71;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,86vw);max-height:70vh;overflow:auto;box-sizing:border-box;padding:16px 18px;border-radius:10px;background:#1d2529f2;color:#f5f2ea;font:14px/1.6 system-ui,"Noto Sans TC",sans-serif;text-align:left}
.ver-box h2{font-size:17px;margin:0}.ver-box h3{font-size:13px;margin:12px 0 4px;opacity:.7}.ver-box ul{margin:0;padding-left:18px}
.ver-box button{float:right;border:0;background:none;color:inherit;font-size:20px;cursor:pointer}`;
document.head.append(style);
const add = (parent, tag, text) => { const el = document.createElement(tag); if (text) el.textContent = text; parent.append(el); return el; };
const button = add(document.body, 'button', BUILD.version), box = document.createElement('div');
button.type = 'button'; button.className = 'ver-btn'; button.title = '這版多了什麼';
// Where no panel is: on the map the upper right, under the round buttons; the sample street has buttons along the bottom
if (location.pathname.startsWith('/street')) button.style.cssText = 'top:max(8px,env(safe-area-inset-top));right:8px';
else button.classList.add('ver-map');
box.className = 'ver-box';
const close = add(box, 'button', '×'); close.type = 'button'; close.setAttribute('aria-label', '關閉');
add(box, 'h2', '這版多了什麼');
for (const {date, lines} of BUILD.changes) { add(box, 'h3', date); const list = add(box, 'ul'); for (const line of lines) add(list, 'li', line); }
button.onclick = () => { button.blur(); box.isConnected ? box.remove() : document.body.append(box); };
close.onclick = () => box.remove();
})();
