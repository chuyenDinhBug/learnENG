import json, glob, os, sys

WROOT = 'cambridge-gd2-output'
WL = json.load(open(f'{WROOT}/batch-03-100.wordlist.json'))
SK = json.load(open(f'{WROOT}/batch-03-100.vi.json'))

print('wordlist words:', len(WL), '| senses:', sum(len(w["entries"]) for w in WL))
print('skeleton words:', len(SK), '| senses:', sum(len(w["senses"]) for w in SK))

parts = {}
for f in sorted(glob.glob(f'{WROOT}/_build/parts/*.json')):
    d = json.load(open(f))
    for k, v in d.items():
        if k in parts:
            sys.exit(f'DUPLICATE word in parts: {k}')
        parts[k] = v

missing = [f'{i:03d}:{w["id"]}' for i, w in enumerate(WL) if w['id'] not in parts]
print('PART FILES PRESENT:', len(parts), '/', len(WL))
if missing:
    print('MISSING PARTS:', missing)

errors = []
used = set()
for i, w in enumerate(WL):
    wid = w['id']
    if wid not in parts:
        continue
    used.add(wid)
    senses = parts[wid]
    entries = w['entries']
    if len(senses) != len(entries):
        errors.append(f'{wid}: senses {len(senses)} != entries {len(entries)}')
        continue
    for j, (entry, sr) in enumerate(zip(entries, senses)):
        if not isinstance(sr, list) or len(sr) != 2:
            errors.append(f'{wid}[{j}]: bad sense record'); continue
        vi, exs = sr
        if not isinstance(vi, str) or not vi.strip():
            errors.append(f'{wid}[{j}]: empty vi')
        ne = len(entry['examples'] or [])
        if not isinstance(exs, list) or len(exs) != ne:
            errors.append(f'{wid}[{j}]: examples {len(exs) if isinstance(exs,list) else "?"} != {ne}')
        else:
            for k, e in enumerate(exs):
                if not isinstance(e, str) or not e.strip():
                    errors.append(f'{wid}[{j}][{k}]: empty example')

print('VALIDATION ERRORS:', len(errors))
for e in errors[:40]:
    print(' -', e)

if not errors and len(parts) == len(WL):
    out = []
    for skw in SK:
        wid = skw['id']
        item = {'id': wid, 'senses': []}
        for skn in skw['senses']:
            vi, exs = parts[wid][len(item['senses'])]
            item['senses'].append({'vi': vi, 'examples': list(exs)})
        out.append(item)
    with open(f'{WROOT}/batch-03-100.vi.json', 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('WROTE batch-03-100.vi.json')