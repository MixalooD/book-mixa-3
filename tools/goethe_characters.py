"""Attach verified timelines and named mentions to the selected Goethe editions."""
import html
import json
import math
from pathlib import Path
import re

CAST = json.loads(Path(__file__).with_name('goethe-characters.json').read_text())


def position(n, count):
    if count == 5:
        return [(0,0),(-1.6,-1.15),(1.6,-1.15),(-1.6,1.15),(1.6,1.15)][n]
    if n < 6:
        return [(0,0),(-1.6,0),(1.6,0),(0,-1.5),(0,1.5),(1.6,-1.5)][n]
    if n < 13:
        angle = 2 * math.pi * (n-6) / 7
        return round(3.25*math.cos(angle),3),round(3.1*math.sin(angle),3)
    angle = 2 * math.pi * (n-13) / (count-13)
    return round(5.5*math.cos(angle),3),round(4.9*math.sin(angle),3)


def make_scheme(key, book):
    spec = CAST[key]
    assert spec['sha256'] == book['source']['sha256']
    people = spec['people']
    text = [html.unescape(re.sub('<[^>]+>', '', row[1])).replace('※','').strip() for row in book['b']]
    labels, lengths = [], [0]
    chapter = section = ''
    for (kind, _), line in zip(book['b'], text):
        if kind == 'h1':
            chapter, section = line, ''
        elif kind == 'h2':
            section = line
        labels.append(' · '.join(filter(None, [chapter, section])))
        lengths.append(lengths[-1] + (0 if kind == 'fig' else len(line)))
    nodes = []
    for n, person in enumerate(people):
        cid = f'c{n}'
        stages = []
        for event in person['events']:
            i = event['i']
            excerpt = event['quote'].removesuffix('…')
            passage = ' / '.join(text[i:i+3]) if book['b'][i][0]=='v' else text[i]
            assert i < book['mainEnd'] and excerpt in passage, (key, person['name'], i)
            stages.append(dict(i=i, t=event['title'], d=event['quote'], l=labels[i],
                               p=round(100*lengths[i+1]/lengths[book['mainEnd']])))
        assert [s['i'] for s in stages] == sorted({s['i'] for s in stages})
        nodes.append([cid,person['name'],person['role'],*position(n,len(people))])
        book['c'].append(dict(id=cid,name=person['name'],role=person['role'],intro=person.get('intro',''),
                              st=stages,arc=person.get('arc') or ' → '.join(s['t'] for s in stages)))
    edges = [[nodes[a][0],nodes[b][0],kind,label] for a,b,kind,label in spec['edges']]

    names = re.compile(r'(?<!\w)(?:'+'|'.join(f'(?P<c{n}>{p["pattern"]})' for n,p in enumerate(people))+r')(?!\w)')
    for i,row in enumerate(book['b'][:book['mainEnd']]):
        if row[0] == 'fig' or not row[1]:
            continue
        # Avoid marking generic role nouns outside the scenes identifying them.
        def mention(match):
            n = int(match.lastgroup[1:])
            if key=='goethe_faust' and n in (13,18,20,21,22):
                bounds = {13:(17195,17395),18:(16741,16874),20:(302,536),21:(302,536),22:(302,536)}
                lo, hi = bounds[n]
                if not lo <= i < hi:
                    return match[0]
            return f'<span class="ch" data-ch="c{n}" role="button" tabindex="0">{match[0]}</span>'
        parts = re.split(r'(<a\b[^>]*>.*?</a>|<[^>]+>)',row[1],flags=re.S)
        row[1] = ''.join(part if part.startswith('<') else names.sub(mention,part) for part in parts)
    return dict(nodes=nodes,edges=edges)
