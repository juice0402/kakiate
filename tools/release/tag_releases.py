"""RELEASES.md の版で、まだタグのないものにタグと Releases を作る（.github/workflows/release.yml が main への push で動かす）
- 版は見出し「## v1.1・2026-11-20」。その下の行（次の見出しまで）が変えたこと（工房のお知らせにそのまま出る）
- タグはその push のコミット（GITHUB_SHA）に。版の行に「（3c569c3）」とコミットを書いたら、そのコミットに
- 古い版から順に（いちばん新しい版が latest になる）
- 名前は RELEASES.md の1行目「# <名前> の版」から
- DRY=1 は、することを出すだけ（手元の確かめ）
"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FILE = os.path.join(ROOT, 'RELEASES.md')
DRY = os.environ.get('DRY') == '1'
HEAD = re.compile(r'^##\s+(v\d+(?:\.\d+)*)\s*・\s*(\d{4}-\d{2}-\d{2})\s*$')
PIN = re.compile(r'（([0-9a-f]{7,40})）')


def git(*a, check=True):
    r = subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True)
    if check and r.returncode:
        sys.exit(f'git {" ".join(a)}: {r.stderr.strip()}')
    return r.stdout.strip()


def name():
    first = open(FILE, encoding='utf-8').readline()
    m = re.match(r'^#\s*(.+?)\s*の版', first)
    return m.group(1) if m else 'ゲーム'


def versions():
    out, cur = [], None
    for line in open(FILE, encoding='utf-8'):
        line = line.rstrip('\n')
        m = HEAD.match(line)
        if m:
            cur = {'v': m.group(1), 'date': m.group(2), 'lines': []}
            out.append(cur)
        elif line.startswith('#'):
            cur = None
        elif cur is not None and line.strip():
            cur['lines'].append(line.strip())
    return out


def main():
    have = set(git('tag', '-l').split())
    todo = [x for x in reversed(versions()) if x['v'] not in have]
    if not todo:
        print('新しい版はない')
        return
    head = os.environ.get('GITHUB_SHA') or git('rev-parse', 'HEAD')
    for x in todo:
        body = '\n'.join(x['lines'])
        pin = PIN.search(body)
        target = git('rev-parse', '--verify', pin.group(1) + '^{commit}') if pin else head
        notes = PIN.sub('', body).strip() or '（変えたことの記録なし）'
        title = f"{name()} {x['v']}"
        print(f"{x['v']} → {target[:7]}\n{notes}")
        if DRY:
            continue
        git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
            'tag', '-a', x['v'], target, '-m', f"{title}（{x['date']}）\n\n{notes}")
        git('push', 'origin', 'refs/tags/' + x['v'])
        r = subprocess.run(['gh', 'release', 'create', x['v'], '--verify-tag', '--title', f"{title}（{x['date']}）", '--notes', notes],
                           cwd=ROOT, capture_output=True, text=True)
        print(r.stdout.strip() or r.stderr.strip())
        if r.returncode:
            sys.exit(f"{x['v']}: Releases を作れなかった（タグはできた）")


if __name__ == '__main__':
    main()
