#!/usr/bin/env python3
"""Build a deterministic versioned, completely offline-capable static PWA.

Run after editing any book, index.html, image, stylesheet or script.
No packages beyond Python 3 standard library are required.
"""
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'
SCRIPT_TAG = re.compile(r'(<script\s+src=")(data/[^"?]+\.js)(?:\?v=[^"&]+)?("></script>)')
SHELL_LINK = re.compile(r'((?:src|href)="\./)(pwa\.js|pwa\.css|notes-transfer\.js|theory-map\.js|extended-search\.js)(?:\?v=[^"&]+)?(")')
DATA_FILES = sorted((ROOT / 'data').glob('*.js'))
ASSETS = ['index.html','pwa.js','pwa.css','notes-transfer.js','theory-map.js','extended-search.js','theory-map-legacy.js','data/theory-map.json','manifest.webmanifest',
          'icons/icon.svg','icons/icon-192.png','icons/icon-512.png',
          'icons/icon-maskable-512.png','icons/apple-touch-icon.png',
          'data/art/frontispiece.webp', 'data/art/shelf-vignettes.webp']

ASSETS += [file.relative_to(ROOT).as_posix() for file in sorted((ROOT / 'data/art/milton').glob('*.webp'))]

ASSETS += ['data/homer-dictionary.html'] + [p.relative_to(ROOT).as_posix() for p in sorted((ROOT / 'data/art/homer').glob('*.webp'))]

ASSETS += [file.relative_to(ROOT).as_posix() for file in sorted((ROOT / 'data/art/pushkin').glob('*.webp'))]

ASSETS += [p.relative_to(ROOT).as_posix() for p in sorted((ROOT / 'data/art/bakhtin').glob('*.webp'))]

ASSETS += [file.relative_to(ROOT).as_posix() for file in sorted((ROOT / 'data/art/goethe').glob('*')) if file.is_file()]

def revision(content):
    return hashlib.sha256(content).hexdigest()[:16]


def build():
    names = ASSETS + [file.relative_to(ROOT).as_posix() for file in DATA_FILES]
    files = {name: revision((ROOT / name).read_bytes()) for name in names
             if name not in ('index.html', 'icons/icon.svg')}

    def version_link(match):
        prefix, name, suffix = match.groups()
        return f'{prefix}{name}?v={files[name]}{suffix}'

    source = INDEX.read_text(encoding='utf-8')
    html, count = SCRIPT_TAG.subn(version_link, source)
    if count != len(DATA_FILES):
        raise RuntimeError(f'Expected {len(DATA_FILES)} book/image script tags, found {count}')
    html, shell_count = SHELL_LINK.subn(version_link, html)
    if shell_count != 5:
        raise RuntimeError(f'Expected 5 application script/style links, found {shell_count}')
    if html != source:
        INDEX.write_text(html, encoding='utf-8')
    files['index.html'] = revision(INDEX.read_bytes())
    template = (ROOT / 'tools/sw.template.js').read_text(encoding='utf-8')
    sw = template.replace('__PRECACHE_FILES__', json.dumps(files, ensure_ascii=False, indent=2))
    (ROOT / 'sw.js').write_text(sw, encoding='utf-8')
    print(f'PWA generated: {revision(sw.encode())}, {len(files)} files cached, {count} data scripts versioned')

if __name__ == '__main__': build()
