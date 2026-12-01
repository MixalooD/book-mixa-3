"""Import the supplied 1978 volume V. Run with the path to its FB2."""
import hashlib
import html
import json
import math
import re
import sys
from pathlib import Path
from pushkin_mentions import mark_mentions
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
# Character event anchors were checked against this particular edition.
digest = hashlib.sha256(source.read_bytes()).hexdigest()
if digest != 'c7124d392869e95efc8271ff40b8e134b113e5865ac0afec3cfb6d126c016c15':
    raise SystemExit('Another FB2 edition: verify the text and event anchors before importing.')
root = ET.parse(source).getroot()
for node in root.iter():
    node.tag = node.tag.split('}')[-1]

def plain(node):
    return ''.join(node.itertext()).strip()

def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))

main, notes = root.findall('body')
novel, plays, sketches, variants, commentary, imprint = main.findall('section')
works = [novel, *plays.findall('section'), *sketches.findall('section')]
books, anchors, links = {}, {}, []
work_ids = {s.get('id'): 'push_' + s.get('id') for s in works}
titles = {work_ids[s.get('id')]:plain(s.find('title')).rstrip('*') for s in works}
footnotes = {s.get('id'):s for s in notes.findall('section')}
def inline(e):
    content = html.escape(e.text or '')
    for child in e:
        body = inline(child)
        if child.tag == 'a':
            href = child.get('{http://www.w3.org/1999/xlink}href','')
            if href.startswith('#n_'):
                num = href[3:]
                foot = footnotes[href[1:]]
                book['n'][num] = ['', '<br>'.join(inline(p) for p in foot if p.tag!='title')]
                body = f'<a class="nr" href="#n-{num}" data-n="{num}">{body}</a>'
            elif href.startswith('#'):
                links.append(href[1:])
                body = f'<a class="ed-ref" href="@@ref{len(links)-1}@@">{body}</a>'
        elif child.tag in ('strong','emphasis','sup'):
            tag = 'em' if child.tag=='emphasis' else child.tag
            body=f'<{tag}>{body}</{tag}>'
        content += body + html.escape(child.tail or '')
    return content

def blocks(e, heading=None):
    rows=book['b']
    if e.get('id'): anchors[e.get('id')]=(bid,len(rows))
    if e.tag in ('p','v','subtitle','text-author'):
        for child in e.iter():
            if child.get('id'): anchors[child.get('id')]=(bid,len(rows))
        txt=plain(e)
        kind=heading or {'v':'v','subtitle':'h2','text-author':'va'}.get(e.tag,'p')
        if kind=='p' and re.fullmatch(r'[IVXLCDM]+',txt): kind='str'
        if kind=='p' and e.find('strong') is not None and len(txt)<45: kind='sp'
        if kind=='p' and txt.startswith('(') and txt.endswith(')'):kind='sd'
        if kind=='p' and txt.isupper() and len(txt)>8 and len(txt)<80:kind='h2'
        rows.append([kind,inline(e).strip()])
    elif e.tag=='empty-line':rows.append(['v',''])
    else:
        for child in e:blocks(child,'h1' if e.tag=='title' else None)
        if e.tag=='stanza' and rows:rows.append(['v',''])

for section in works:
    bid=work_ids[section.get('id')]
    book=books[bid]={'b':[], 'n':{},'c':[]}
    blocks(section)
    book['mainEnd']=len(book['b'])

# Keep the reading order of each apparatus and its original link targets.
by_title={title.upper():key for key,title in titles.items()}
for elem in variants:
    if elem.tag=='title':continue
    if plain(elem) in by_title:
        bid=by_title[plain(elem)];book=books[bid]
        if bid==work_ids['s001']:anchors['s004']=(bid,len(book['b']))
        book['b'].append(['h1','Из ранних редакций'])
    blocks(elem)
for elem in commentary:
    if elem.tag=='title':continue
    sid=(elem.get('id') or '').replace('c','s',1)
    if sid in work_ids:
        bid=work_ids[sid];book=books[bid];book['b'].append(['h1','Комментарии издания'])
    elif sid=='s004':
        bid=work_ids['s001'];book=books[bid];book['b'].append(['h1','Комментарии к ранним редакциям тома'])
    blocks(elem)
for bid,book in books.items():blocks(imprint)

def resolve(m):
    target=links[int(m[1])]
    key,i=anchors[target]
    return f'#{key}@{i}'

def commentary_ranges(bid, rows):
    # In this edition notes follow the text. Links back from editorial
    # headings are navigation and do not define commentary entries.
    link = re.compile(r'<a class="ed-ref" href="#' + re.escape(bid) + r'@(\d+)">')
    starts = {target for i, (_, text, *_) in enumerate(rows)
              for target in map(int, link.findall(text)) if target > i}
    boundaries = starts | {i for i, row in enumerate(rows) if row[0] == 'h1'} | {len(rows)}
    ordered = sorted(boundaries)
    return {start: end for start, end in zip(ordered, ordered[1:]) if start in starts}

research=json.loads((ROOT/'tools/pushkin-characters.json').read_text())
schemes={}
for bid,book in books.items():
    book['b']=json.loads(re.sub(r'@@ref(\d+)@@',resolve,dump(book['b'])))
    book['commentary'] = commentary_ranges(bid, book['b'])
    text=[html.unescape(re.sub('<[^>]+>','',b[1])) for b in book['b'][:book['mainEnd']]]
    spec=research[bid]
    nodes=[]
    for j,(name,role,events) in enumerate(spec['people']):
        stages=[]
        for i,title,*quote in events:
            assert i<len(text) and text[i],(bid,i)
            excerpt=quote[0] if quote else text[i]
            assert excerpt in text[i], (bid,i,excerpt)
            stages.append(dict(i=i,t=title,d=excerpt[:220]+('…' if len(excerpt)>220 else ''),l=titles[bid],p=round(100*sum(map(len,text[:i+1]))/max(1,sum(map(len,text))))))
        cid=f'c{j}'
        book['c'].append(dict(id=cid,name=name,role=role,intro=spec.get('introductions',{}).get(name,role),arc=' → '.join(s['t'] for s in stages),st=stages))
        count=spec['originalCount']
        # Existing ink is stored in diagram coordinates. Keep the original
        # ring fixed and add the new cast around it without moving old nodes.
        if j < count:
            angle=2*math.pi*j/count
            x=math.cos(angle)*max(1.05,count*.28)
            y=math.sin(angle)*max(1,count*.22)
        else:
            slot=j-count
            ring=1
            capacity=12
            while slot>=capacity:
                slot-=capacity
                ring+=1
                capacity=12*ring
            angle=2*math.pi*slot/capacity
            x=math.cos(angle)*(max(1.05,count*.28)+1.75*ring)
            y=math.sin(angle)*(max(1,count*.22)+1.55*ring)
        nodes.append([cid,name,role,round(x,3),round(y,3)])
    mark_mentions(bid,book['b'][:book['mainEnd']],spec['people'])
    schemes[bid]=dict(nodes=nodes,edges=[[f'c{a}',f'c{b}',typ,label] for a,b,typ,label in spec['edges']])
# Verify textual completeness independently of the rendering/tag classification.
for section in works:
    book = books[work_ids[section.get('id')]]
    original = [' '.join(plain(e).split()) for e in section.iter()
                if e.tag in {'v','p','subtitle','text-author'} and plain(e)]
    rendered = [' '.join(html.unescape(re.sub('<[^>]*>', '', row[1])).split())
                for row in book['b'][:book['mainEnd']]]
    if original != [line for line in rendered if line]:
        raise ValueError(f'Text mismatch in {section.get("id")}')
out=ROOT/'data/b-pushkin.js'
out.write_text('Object.assign(window.__BOOKS,'+dump(books)+');\nObject.assign(window.__SCH,'+dump(schemes)+');\nwindow.__PUSHKIN='+dump(titles)+';\n')
print(len(books),'books;',len(links),'internal references;',source.name,hashlib.sha256(source.read_bytes()).hexdigest())
