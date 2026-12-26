"""Что напечатал настоящий Python. Запускать после правок в programs: python packages/lang/test/reference.py"""
import contextlib
import io
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
sys.setrecursionlimit(1000)
out = {}
for path in sorted((here / 'programs').glob('*.py')):
    env, text = {'__name__': 'reference'}, io.StringIO()
    exec(compile(path.read_text(encoding='utf8'), str(path), 'exec'), env)
    with contextlib.redirect_stdout(text):
        env['main']([5, 3, 8, 1, 9, 2])
    out[path.stem] = text.getvalue().splitlines()
(here / 'expected.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
print(', '.join(f'{k}: {len(v)}' for k, v in out.items()))
