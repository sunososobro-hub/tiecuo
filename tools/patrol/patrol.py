#!/usr/bin/env python3
"""本機巡邏員：只讀 GitHub，用固定規則判紅黃綠，狀態變了才通知（#487）。只用標準函式庫。"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OWNER = 'sunososobro-hub'
REPO = OWNER + '/tin-apocalypse'
MODELS_REPO = OWNER + '/meshmoor'
STALE_MINUTES = 15
OLLAMA_URL = 'http://127.0.0.1:11434/api/generate'
OLLAMA_MODEL = 'qwen3:8b'
LIGHTS = {'red': '🔴', 'yellow': '🟡', 'green': '🟢'}


def api(path):
    """GET only. The token comes from the environment and is never printed or stored."""
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'tin-patrol'}
    token = os.environ.get('PATROL_GITHUB_TOKEN', '').strip()
    request = urllib.request.Request('https://api.github.com/' + path, headers=headers)
    if token:
        # unredirected: urllib must not carry the token to another host
        request.add_unredirected_header('Authorization', 'Bearer ' + token)
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def api_all(path):
    items = []
    for page in range(1, 11):
        batch = api('%s&per_page=100&page=%d' % (path, page))
        items += batch
        if len(batch) < 100:
            break
    return items


def when(text):
    return datetime.fromisoformat(text.replace('Z', '+00:00'))


def fetch():
    issues = api_all('repos/%s/issues?state=open' % REPO)
    comments = {}
    for issue in issues:
        if 'pull_request' not in issue and 'claimed' in label_names(issue) and issue.get('comments'):
            comments[issue['number']] = api_all('repos/%s/issues/%d/comments?sort=created' % (REPO, issue['number']))
    # Two ways to production (#887): promotion runs inside pr-validate on a push to dev, a direct fix runs deploy on main
    runs = [run for query in ('pr-validate.yml/runs?branch=dev&event=push', 'deploy.yml/runs?branch=main')
            for run in api('repos/%s/actions/workflows/%s&status=completed&per_page=20' % (REPO, query))['workflow_runs']]
    runs.sort(key=lambda run: run['created_at'], reverse=True)
    commits = api('repos/%s/commits?per_page=1' % MODELS_REPO)
    return {
        'issues': issues,
        'comments': comments,
        'runs': runs,
        'meshmoor_sha': commits[0]['sha'] if commits else '',
    }


def label_names(issue):
    return {label['name'] for label in issue.get('labels', [])}


def is_owner(item):
    return (item.get('user') or {}).get('login') == OWNER


def same_title(a, b):
    a, b = (re.sub(r'[\W_]+', '', t).lower() for t in (a, b))
    # titles that differ only in a number (part 1, part 2) are not duplicates
    if re.findall(r'\d+', a) != re.findall(r'\d+', b):
        return False
    return a == b or difflib.SequenceMatcher(None, a, b).ratio() >= 0.9


def judge(data, previous, now):
    """Fixed rules. Returns (level, three lines, signature). Public repo: other people's titles are never quoted."""
    issues = [i for i in data['issues'] if 'pull_request' not in i]
    pulls = [i for i in data['issues'] if 'pull_request' in i]
    mine = [i for i in issues if is_owner(i)]

    # cancelled/skipped runs say nothing about the site
    finished = [r for r in data['runs'] if r.get('conclusion') not in ('cancelled', 'skipped', 'neutral', None)]
    red = bool(finished) and finished[0]['conclusion'] != 'success'

    stale = []
    for issue in mine:
        if 'claimed' not in label_names(issue):
            continue
        notes = [c for c in data['comments'].get(issue['number'], []) if is_owner(c)]
        last = max([when(c['created_at']) for c in notes], default=when(issue['updated_at']))
        if (now - last).total_seconds() > STALE_MINUTES * 60:
            stale.append(issue['number'])
    stale.sort()

    ordered = sorted(mine, key=lambda i: i['number'])
    duplicates = [(a['number'], b['number']) for n, a in enumerate(ordered)
                  for b in ordered[n + 1:] if same_title(a['title'], b['title'])]
    need_owner = sorted(i['number'] for i in mine if 'needs-owner' in label_names(i))
    strangers = sorted(p['number'] for p in pulls if not is_owner(p))
    sha = data['meshmoor_sha']
    new_models = bool(previous.get('meshmoor_sha')) and previous['meshmoor_sha'] != sha

    def refs(numbers):
        text = '、'.join('#%d' % n for n in numbers[:5])
        return text + ('等 %d 張' % len(numbers) if len(numbers) > 5 else '')

    problems = []
    todo = []
    if red:
        problems.append('deploy 紅燈')
        todo.append('看 deploy 失敗紀錄')
    if stale:
        problems.append('%d 張認領沒進度' % len(stale))
        todo.append('查 ' + refs(stale))
    if duplicates:
        problems.append('%d 組標題重複' % len(duplicates))
        todo.append('併掉 ' + '、'.join('#%d/#%d' % pair for pair in duplicates[:3]))
    if need_owner:
        todo.append('回覆 ' + refs(need_owner))
    if strangers:
        todo.append('看別人的 PR ' + refs(strangers))

    level = 'red' if red else 'yellow' if problems or need_owner or strangers else 'green'
    head = '，'.join(problems) or ('有事等你' if level == 'yellow' else '一切正常')
    if new_models:
        head += '（meshmoor 有新 commit）'
    lines = [
        '%s %s' % (LIGHTS[level], head),
        '👉 要你做：' + ('；'.join(todo) or '沒有'),
        '⏳ 還剩：%d 張單、%d 個 PR' % (len(issues), len(pulls)),
    ]
    signature = json.dumps([level, stale, duplicates, need_owner, strangers, len(issues), len(pulls), sha])
    return level, lines, signature


def good_reply(text, lines):
    """Accept the model's wording only if it keeps the shape, the light and the numbers."""
    reply = [line.strip() for line in text.strip().splitlines() if line.strip()]
    if len(reply) != 3:
        return None
    if not all(new.startswith(old.split()[0]) for new, old in zip(reply, lines)):
        return None
    for new, old in zip(reply, lines):
        if sorted(re.findall(r'#?\d+', new)) != sorted(re.findall(r'#?\d+', old)):
            return None
    return reply


def reword(lines):
    prompt = ('把下面三行改寫成通順的繁體中文。保持三行、開頭符號、所有數字和單號，不要加新內容：\n'
              + '\n'.join(lines))
    body = json.dumps({'model': OLLAMA_MODEL, 'prompt': prompt, 'stream': False, 'think': False,
                       'options': {'temperature': 0}}).encode()
    try:
        request = urllib.request.Request(OLLAMA_URL, data=body, headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(request, timeout=120) as response:
            text = json.load(response)['response']
        text = re.sub(r'<think>.*?</think>', '', text, flags=re.S)
        return good_reply(text, lines) or lines
    except Exception:  # Ollama off or odd answer: the rule result is enough
        return lines


def notify(lines):
    message = '\n'.join(lines)
    # the text goes through the environment or argv, never into the script source
    env = dict(os.environ, PATROL_MSG=message)
    env.pop('PATROL_GITHUB_TOKEN', None)
    if sys.platform == 'win32':
        script = ('Add-Type -AssemblyName System.Windows.Forms,System.Drawing;'
                  '$n=New-Object System.Windows.Forms.NotifyIcon;'
                  '$n.Icon=[System.Drawing.SystemIcons]::Information;$n.Visible=$true;'
                  "$n.ShowBalloonTip(10000,'巡邏員',$env:PATROL_MSG,'Info');"
                  'Start-Sleep -Seconds 10;$n.Dispose()')
        command = ['powershell', '-NoProfile', '-NonInteractive', '-Command', script]
    elif sys.platform == 'darwin':
        command = ['osascript', '-e', 'on run argv', '-e',
                   'display notification (item 1 of argv) with title "巡邏員"', '-e', 'end run', message]
    else:
        command = ['notify-send', '巡邏員', message]
    try:
        subprocess.run(command, env=env, timeout=60, check=False,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except (OSError, subprocess.SubprocessError):
        pass  # the log file still has it


def run(folder, fetcher=fetch, rewriter=reword, notifier=notify, now=None):
    """One round. Returns the three lines if the state changed, else None."""
    now = now or datetime.now(timezone.utc)
    folder.mkdir(parents=True, exist_ok=True)
    state_file = folder / 'state.json'
    try:
        previous = json.loads(state_file.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        previous = {}
    try:
        data = fetcher()
        _, lines, signature = judge(data, previous, now)
        state = {'signature': signature, 'meshmoor_sha': data['meshmoor_sha']}
    except Exception as error:
        # only the type or HTTP status: never headers or the request
        reason = 'HTTP %d' % error.code if isinstance(error, urllib.error.HTTPError) else type(error).__name__
        lines = ['🔴 巡邏失敗：讀不到 GitHub（%s）' % reason, '👉 要你做：檢查網路和 token', '⏳ 還剩：不明']
        state = dict(previous, signature='error:' + reason)
    if state['signature'] == previous.get('signature'):
        return None
    lines = rewriter(lines)
    with (folder / 'patrol.log').open('a', encoding='utf-8') as log:
        log.write('[%s]\n%s\n' % (now.astimezone().strftime('%Y-%m-%d %H:%M'), '\n'.join(lines)))
    notifier(lines)
    state_file.write_text(json.dumps(state), encoding='utf-8')
    return lines


def main():
    parser = argparse.ArgumentParser(description='本機巡邏員')
    parser.add_argument('--dir', type=Path, default=Path.home() / '.tin-patrol', help='狀態和記錄檔的資料夾')
    args = parser.parse_args()
    lines = run(args.dir)
    if sys.stdout:  # pythonw has no console
        if hasattr(sys.stdout, 'reconfigure'):
            sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        print('\n'.join(lines) if lines else '狀態沒變')


if __name__ == '__main__':
    main()
