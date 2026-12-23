// node tools/proofread.cjs [book-id] > review.tsv
// Read only. Locations use zero-based block indices or note keys.
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '../data');
global.window = {__BOOKS:{}, __SCH:{}};
for (const file of fs.readdirSync(dir).sort()) {
  if (/^b-.*\.js$/.test(file)) require(path.join(dir, file));
}
const rules = {
  'Смешение алфавитов': /[а-яёa-z]*[а-яё][a-z][а-яёa-z]*|[a-z]+[а-яё][а-яёa-z]*/giu,
  'Цифра внутри слова': /[а-яё]+\d+[а-яё]+/giu,
  'Повтор': /(?<!\p{L})([а-яё]{3,})\s+\1(?!\p{L})/giu,
  'Знак': /�+|,,+|;;+|см,\s*прим/giu,
  'Отсылка': /^(?!.*↳)см[.,]\s*прим.{0,90}(?:с\.|стр\.)\s*\d+/giu
};
const rows = new Map();
let books = 0;
for (const [id, book] of Object.entries(window.__BOOKS)) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  books++;
  function scan(loc, html) {
    if (typeof html !== 'string') return;
    const s = html.replace(/<a\b[^>]*data-n=[^>]*>.*?<\/a>/gis,'')
      .replace(/<\/?(?:td|th|tr|br|p)\b[^>]*>/gi,' ')
      .replace(/<[^>]+>/g,'').replace(/&(?:quot|apos|#x27|#39);/gi,"'").replace(/&nbsp;|\s+/g,' ').trim();
    function flag(type, word, i) {
      const key = JSON.stringify([id,type,word]);
      if (!rows.has(key)) rows.set(key,[type,id,loc,word,0,s.slice(Math.max(0,i-38),i+word.length+38)]);
      rows.get(key)[4]++;
    }
    for (const m of html.matchAll(/data-n=["']([^"']+)["']/g))
      if (!book.n?.[m[1]]) flag('Нет сноски',m[1],0);
    for (const [type,re] of Object.entries(rules))
      for (const m of s.matchAll(re)) flag(type,m[0],m.index);
  }
  book.b.forEach(([kind,body],i)=>{ if (kind !== 'note') scan(i,body); });
  for (const [key,note] of Object.entries(book.n||{}))
    for (const part of [note].flat(Infinity)) scan(key,part);
}
if (!books) throw Error('Книга не найдена');
console.log('Тип\tТекст\tПервое место\tФрагмент\tКоличество\tКонтекст');
for (const row of rows.values()) console.log(row.join('\t'));
console.error('Текстов',books,'Групп для проверки',rows.size);
