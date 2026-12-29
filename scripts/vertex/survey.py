"""Which flags real forms use, with examples: the first step for an unknown flag.

  python scripts/vertex/survey.py FOLDER KEYWORD POSITION [KNOWN]
  python scripts/vertex/survey.py C:/vxbd320 field 1 4111     bits of field(n)= "name" TYPE ..., no examples of 1+2+4+8+4096

POSITION counts the values after "=" from 0. KNOWN is the sum of the bits to give no examples of.
"""
import collections, os, re, sys

if len(sys.argv) < 4: sys.exit(__doc__)
root, keyword, pos = sys.argv[1], sys.argv[2], int(sys.argv[3])
known = int(sys.argv[4]) if len(sys.argv) > 4 else 0
line = re.compile(r'^\s*' + re.escape(keyword) + r'\s*\(\s*\d+\s*\)\s*=\s*(.*)$', re.I)
uses, examples, seen, forms = collections.Counter(), collections.defaultdict(list), set(), 0
for folder, _, files in os.walk(root):
    for f in files:
        if not f.lower().endswith(('.vxf', '.frm', '.form', '.vf')): continue
        path = os.path.join(folder, f)
        try:
            with open(path, encoding='latin-1') as fh: lines = fh.read().split('\n')
        except OSError: continue
        forms += 1
        for i, l in enumerate(lines, 1):
            m = line.match(l)
            values = re.findall(r'"[^"]*"|\{[^}]*\}|\S+', m[1]) if m else []
            if len(values) <= pos or not re.fullmatch(r'\d+(\+\d+)*', values[pos]): continue
            total = sum(map(int, values[pos].split('+')))
            for bit in (1 << b for b in range(26)):
                if not total & bit: continue
                uses[bit] += 1
                if not known & bit and (bit, f) not in seen and len(examples[bit]) < 7:
                    seen.add((bit, f))
                    examples[bit].append(f'{os.path.relpath(path, root)}:{i}  {l.strip()[:150]}')
print(forms, 'forms, uses per bit:', ', '.join(f'{b}: {n}' for b, n in sorted(uses.items())))
for bit in sorted(examples): print(f'== {bit}\n  ' + '\n  '.join(examples[bit]))
