"""Build the Goethe shelf from the four supplied FB2 editions (Faust may be zipped).

Usage: python tools/import_goethe.py SOURCE [SOURCE ...]
"""
import argparse
import base64
import hashlib
import html
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile, is_zipfile

from import_fb2 import XLINK, dimensions

ROOT = Path(__file__).resolve().parents[1]
PLAYS = {'ИФИГЕНИЯ В ТАВРИДЕ': 'goethe_iphigenia', 'ТОРКВАТО ТАССО': 'goethe_tasso'}
INLINE = {'emphasis': 'em', 'strong': 'strong', 'sub': 'sub', 'sup': 'sup'}


def plain(e):
    return ''.join(e.itertext()).strip()


def title(e):
    t = e.find('title')
    return ' '.join(plain(t).split()) if t is not None else ''


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def inline(e):
    out = html.escape(e.text or '', quote=False)
    for child in e:
        body = inline(child)
        if child.tag == 'a':
            target = re.fullmatch(r'#(?:n_|_ftn)(\d+)', child.get(XLINK, ''))
            if not target:
                raise ValueError(child.attrib)
            n = target[1]
            body = f'<a class="nr" href="#n-{n}" data-n="{n}" aria-label="Примечание {n}">{body}</a>'
        else:
            tag = INLINE[child.tag]
            body = f'<{tag}>{body}</{tag}>'
        out += body + html.escape(child.tail or '', quote=False)
    return out


def clean(s):
    return html.unescape(re.sub('<[^>]+>', '', s))


def convert(root, key, literary, appendix, digest, images):
    notes = {s.get('id')[2:]: '<br>'.join(inline(p) for p in s.iter() if p.tag in ('v', 'p') and p not in s.findall('title/p'))
             for s in root.find("body[@name='notes']").findall('section')}
    binaries = {b.get('id'): b for b in root.findall('binary')}
    rows, originals = [], []
    section_name = ''
    drama = key in {*PLAYS.values(), 'goethe_faust'}

    def walk(e, depth=0, context=''):
        nonlocal section_name
        tag = e.tag
        if tag == 'title':
            section_name = re.sub(r'\[\d+\]', '', ' '.join(plain(e).split()))
            for p in e:
                walk(p, depth, 'heading')
        elif tag in ('section', 'poem', 'stanza', 'cite', 'epigraph'):
            if tag == 'section' and title(e).startswith('Посвящение['):
                context = 'v'
            for child in e:
                walk(child, depth + (tag == 'section'), 'sd' if tag == 'cite' and drama else context)
            if tag == 'stanza':
                rows.append(['v', ''])
        elif tag in ('p', 'v', 'subtitle', 'text-author'):
            value = inline(e).strip()
            if not value:
                return
            originals.append(plain(e))
            if context == 'heading':
                kind = 'h1' if depth <= 2 else 'h2'
            elif tag == 'subtitle':
                kind = ('sd' if plain(e).startswith('(') else 'sp') if drama else 'h2'
            elif context == 'v':
                kind = 'v'
            elif tag == 'p' and key == 'goethe_faust' and len(e) and e[0].tag in ('emphasis','strong') and len(plain(e)) < 85:
                kind = 'sp' if re.fullmatch(r'[А-ЯЁа-яёA-Za-z -]+', plain(e)) else 'sd'
            else:
                kind = {'v':'v', 'text-author':'va'}.get(tag, context or 'p')
            rows.append([kind, value])
        elif tag == 'image':
            name = e.get(XLINK).lstrip('#')
            image_key = key + '-' + Path(name).stem
            binary = binaries[name]
            raw = base64.b64decode(binary.text)
            suffix = '.jpg' if binary.get('content-type') == 'image/jpeg' else '.png'
            filename = 'data/art/goethe/' + image_key + suffix
            target = ROOT / filename
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(raw)
            w,h = dimensions(raw)
            caption = ''
            if key == 'goethe_faust':
                caption = ('И. В. Гёте. Гравюра по портрету Иозефа Штилера (1828)' if name == 'i_001.jpg'
                           else 'Мориц Рецш · '+section_name)
            images[image_key] = dict(w=w,h=h,src=filename,caption=caption)
            rows.append(['fig', image_key])
        elif tag == 'empty-line':
            rows.append(['v',''])
        else:
            raise ValueError(tag)

    for e in literary:
        walk(e)
    end = len(rows)
    for label, e in appendix:
        if label:
            rows.append(['h1', label])
        walk(e)
    expected = [plain(e) for sect in literary + [e for _,e in appendix] for e in sect.iter()
                if e.tag in ('p','v','subtitle','text-author') and plain(e)]
    assert expected == originals
    for (_,s),t in zip([r for r in rows if r[0]!='fig' and r[1] and r[1]!='Комментарии издания'], originals, strict=True):
        assert clean(s).strip() == t, (s, t)
    used = set(re.findall(r'data-n="(\d+)"', ''.join(s for _,s in rows)))
    definitions = {n:['',notes[n]] for n in sorted(used,key=int)}
    add_editor_notes(rows, end, definitions)
    return dict(b=rows,n=definitions,mainEnd=end,c=[],source=dict(sha256=digest,paragraphs=len(originals)))


def add_editor_notes(rows, end, definitions):
    # Some editions print a commentary keyed by italic incipits without FB2 links.
    # Only attach a marker when the quoted words identify a single text block.
    def normal(text):
        return ' '.join(clean(text).casefold().replace('ё','е').split()).strip('«»"….,:;!?— ')
    lines = [normal(s) if kind not in ('fig','h1','h2','sp') else '' for kind,s in rows[:end]]
    for i in range(end, len(rows)):
        kind, entry = rows[i]
        lemma = re.match(r'<em>(.+?)</em>', entry, re.S)
        if kind != 'p' or not lemma or len(entry[lemma.end():].strip()) < 6:
            continue
        words = normal(lemma[1])
        if len(words) < 4:
            continue
        match = re.compile(r'(?<!\w)'+re.escape(words)+r'(?!\w)')
        targets = [j for j,line in enumerate(lines) if match.search(line)]
        if len(targets) == 1:
            ref = 'ed'+str(i)
            marker = f'<a class="nr" href="#n-{ref}" data-n="{ref}" aria-label="Комментарий издания">※</a>'
            pattern = re.escape(words).replace(r'\ ', r'\s+').replace('е', '[её]')
            phrase = re.compile(r'(?<!\w)' + pattern + r'(?!\w)', re.I)
            row = rows[targets[0]]
            parts = re.split(r'(<a\b[^>]*>.*?</a>|<[^>]+>)', row[1], flags=re.S)
            for n, part in enumerate(parts):
                if not part.startswith('<') and phrase.search(part):
                    parts[n] = phrase.sub(lambda m: m[0]+marker, part, count=1)
                    definitions[ref] = ['',entry]
                    row[1] = ''.join(parts)
                    break


def read_books(paths, images):
    books = {}
    for path in paths:
        if is_zipfile(path):
            with ZipFile(path) as z:
                name, = [n for n in z.namelist() if n.lower().endswith('.fb2')]
                raw = z.read(name)
        else:
            raw = path.read_bytes()
        root = ET.fromstring(raw)
        for e in root.iter():
            e.tag = e.tag.split('}')[-1]
        body = root.find('body')
        sections = body.findall('section')
        name = plain(root.find('.//book-title'))
        works = []
        if name == 'Фауст':
            intro, work = sections
            works.append(('goethe_faust', [intro, work], []))
        elif 'Том пятый' in name:
            plays, epics = sections
            comments = next(s for s in epics.findall('section') if title(s)=='Комментарии')
            for play in plays.findall('section'):
                if title(play) in PLAYS:
                    commentary = next(s for s in comments.findall('section') if title(s)==title(play))
                    works.append((PLAYS[title(play)],[play],[('Комментарии издания',commentary)]))
        else:
            key = {'седьмой':'goethe_apprentice','восьмой':'goethe_travels'}[name.split('Том ')[1].split('.')[0]]
            work, = sections
            commentary = work.findall('section')[-1]
            assert title(commentary) == 'КОММЕНТАРИИ'
            work.remove(commentary)
            works.append((key,[work],[('',commentary)]))
        for key, literary, appendix in works:
            books[key] = convert(root,key,literary,appendix,hashlib.sha256(raw).hexdigest(),images)
    if len(books)!=5:
        raise ValueError('Expected both Meister novels, both plays and Faust')
    return books


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files',nargs='+',type=Path)
    paths = parser.parse_args().files
    images = {}
    books = read_books(paths, images)
    from goethe_characters import make_scheme
    schemes = {key:make_scheme(key,book) for key,book in sorted(books.items())}
    script = ''.join(f'Object.assign(window.{var},{dump(dict(sorted(data.items())))});\n'
                     for var,data in [('__BOOKS',books),('__IMG',images),('__SCH',schemes)])
    (ROOT/'data/b-goethe.js').write_text(script,encoding='utf-8')
