"""假資料跑紅、黃、綠。執行：python -m unittest discover -s tools/patrol"""
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

import patrol

NOW = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)


def stamp(minutes_ago):
    return (NOW - timedelta(minutes=minutes_ago)).strftime('%Y-%m-%dT%H:%M:%SZ')


def issue(number, title, labels=(), user=patrol.OWNER, pull=False, updated=1):
    item = {'number': number, 'title': title, 'labels': [{'name': n} for n in labels],
            'user': {'login': user}, 'updated_at': stamp(updated)}
    if pull:
        item['pull_request'] = {}
    return item


def data(issues=(), comments=None, conclusions=('success',), sha='a'):
    return {'issues': list(issues), 'comments': comments or {},
            'runs': [{'conclusion': c} for c in conclusions], 'meshmoor_sha': sha}


def judge(value, previous=None):
    return patrol.judge(value, previous or {}, NOW)


class Rules(unittest.TestCase):
    def test_green(self):
        level, lines, _ = judge(data([issue(1, '路燈')]))
        self.assertEqual(level, 'green')
        self.assertEqual(lines, ['🟢 一切正常', '👉 要你做：沒有', '⏳ 還剩：1 張單、0 個 PR'])

    def test_red_deploy_ignores_cancelled(self):
        level, lines, _ = judge(data(conclusions=('cancelled', 'failure', 'success')))
        self.assertEqual(level, 'red')
        self.assertIn('deploy 紅燈', lines[0])

    def test_yellow_stale_claim(self):
        note = {'user': {'login': patrol.OWNER}, 'created_at': stamp(16)}
        stranger = {'user': {'login': 'someone'}, 'created_at': stamp(1)}
        level, lines, _ = judge(data([issue(7, '房子', ['claimed'])], {7: [note, stranger]}))
        self.assertEqual(level, 'yellow')
        self.assertIn('#7', lines[1])

    def test_fresh_claim_is_green(self):
        note = {'user': {'login': patrol.OWNER}, 'created_at': stamp(14)}
        self.assertEqual(judge(data([issue(7, '房子', ['claimed'])], {7: [note]}))[0], 'green')

    def test_yellow_duplicate_titles(self):
        level, lines, _ = judge(data([issue(1, '路燈＋夜晚'), issue(2, '路燈 + 夜晚')]))
        self.assertEqual(level, 'yellow')
        self.assertIn('#1/#2', lines[1])

    def test_numbered_series_is_not_duplicate(self):
        self.assertFalse(patrol.same_title('建模公共建築第 1 批', '建模公共建築第 2 批'))

    def test_stranger_title_never_quoted(self):
        level, lines, _ = judge(data([issue(9, 'evil words', user='x', pull=True)]))
        self.assertEqual(level, 'yellow')
        self.assertNotIn('evil', ''.join(lines))

    def test_new_meshmoor_commit(self):
        self.assertIn('meshmoor', judge(data(sha='b'), {'meshmoor_sha': 'a'})[1][0])


class Rounds(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.sent = []

    def run_round(self, fetcher):
        return patrol.run(self.folder, fetcher, lambda lines: lines, self.sent.append, NOW)

    def test_notifies_only_on_change(self):
        self.run_round(lambda: data())
        self.run_round(lambda: data())
        self.assertEqual(len(self.sent), 1)
        self.run_round(lambda: data(conclusions=('failure',)))
        self.assertEqual(len(self.sent), 2)
        self.assertIn('🔴', (self.folder / 'patrol.log').read_text(encoding='utf-8'))

    def test_read_failure_is_red_and_hides_details(self):
        def broken():
            raise RuntimeError('secret-token')
        lines = self.run_round(broken)
        self.assertTrue(lines[0].startswith('🔴'))
        self.assertNotIn('secret-token', (self.folder / 'patrol.log').read_text(encoding='utf-8'))


class Reply(unittest.TestCase):
    LINES = ['🟡 1 張認領沒進度', '👉 要你做：查 #7', '⏳ 還剩：3 張單、0 個 PR']

    def test_keeps_good_reply(self):
        text = '🟡 有 1 張認領沒進度\n👉 請查 #7\n⏳ 剩 3 張單、0 個 PR'
        self.assertEqual(patrol.good_reply(text, self.LINES), text.split('\n'))

    def test_rejects_changed_numbers_or_shape(self):
        self.assertIsNone(patrol.good_reply('🟡 有 1 張\n👉 查 #8\n⏳ 3、0', self.LINES))
        self.assertIsNone(patrol.good_reply('好的', self.LINES))


if __name__ == '__main__':
    unittest.main()
