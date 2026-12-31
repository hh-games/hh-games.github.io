import { designs } from './catalog.js';
import { decodePost, koreaDate, QueryError } from './services.js?v=keep1';

// 월별 운영 수치와 섞이지 않도록 이 예시는 비연결 상태에서만 만든다.
export function preview(days) {
  const base = [
    ['game/match3', 3856], ['toy/mallang', 3182], ['meme/tanghulu', 2417],
    ['fidget/popit', 2105], ['toy/slime', 1861], ['meme/kineticsand', 1640],
    ['fidget/spinner', 1476], ['game/runner', 1382], ['meme/cottoncandy', 1270],
    ['toy/wax', 1082], ['fidget/keycap', 975], ['meme/orbeez', 917],
    ['game/crowd', 830], ['game/dash', 645], ['game/sort', 571], ['game/piano', 430],
    ['game/drop',320], ['game/jump',251], ['meme/coaster',220], ['fidget/elevator',201]
  ];
  const now = Date.now();
  const dayKeys = Array.from({length:days}, (_,i)=>koreaDate(now-(days-1-i)*86400000).replaceAll('-',''));
  const daily = {};
  const rows = base.map(([id,value],i)=>{
    const [group,key]=id.split('/');
    const n = Math.round(value*days/28);
    for(let j=0;j<days;j++) {
      const day = dayKeys[j];
      const count = Math.round(n/days*(.82+j/days*.3+.18*Math.sin(j*1.7)+.14*Math.cos(j*2.67+i*.08)));
      daily[day]=(daily[day]||0)+count;
    }
    return {group,key,n};
  });
  const examples = [
    ['toy_request','반짝이는 별 모양 말랑이도 만들어 주세요!','mallang:10','ko'],
    ['feedback','슬라임 팡 기록을 어디에서 확인할 수 있나요?','slime:2','ko'],
    ['bug','화면을 돌린 뒤 버튼이 작게 보여요.','popit:0','ko'],
    ['toy_request','Could you add a rainbow jellyfish?','mallang:8','en'],
    ['toy_request','눌렀을 때 색이 바뀌는 포도 슬라임도 갖고 싶어요.','slime:0','ko'],
    ['feedback','불멍 소리가 편안해서 좋아요.','firewatch:0','ko'],
    ['toy_request','ネコの肉球のおもちゃで遊びたいです。','mallang:1','ja'],
    ['feedback','¿Se puede cambiar el color?','wax:3','es'],
    ['bug','소리를 다시 켜도 바로 들리지 않아요.','spinner:0','ko'],
    ['toy_request','바닷속 동물 퍼즐도 해 보고 싶어요.','orbeez:0','ko'],
    ['feedback','매일 하나씩 새로운 장난감을 추천받고 싶어요.','tanghulu:0','ko'],
    ['toy_request','딸기 크림을 짜는 장난감이 있으면 좋겠어요.','keycap:0','ko']
  ];
  const count = Math.min(24,Math.ceil(days*.53)+3);
  const elapsed = now-Date.parse(koreaDate(now)+'T00:00:00+09:00');
  const posts = Array.from({length:count},(_,i)=>{
    const [category,text,toy,lang] = examples[i%examples.length];
    const dt = (elapsed+(days-1)*86400000)*Math.pow(i/count,1.65);
    return {category,text,toy,lang,created:new Date(now-dt).toISOString(),ver:i%5===4?'3.49':'3.50',platform:'android'};
  });
  const options = [];
  for (const [key, values] of Object.entries(designs)) {
    values.forEach((_,index)=>options.push({key,group:key,index,n:Math.round(days*(3+24*Math.abs(Math.cos(index*1.16+.2))))}));
  }
  return {views:{rows,daily},designs:{rows:options},posts:{rows:posts}};
}

// Exported GA4 CSVs can contain comments, quoted commas, and several header lines.
function parseCSV(line) {
  const cols = [''];
  let quoted = false;
  for (let i=0; i<line.length; i++) {
    const ch=line[i];
    if (ch==='"') {
      if (quoted && line[i+1]==='"') {cols[cols.length-1]+='"'; i++;}
      else quoted=!quoted;
    } else if (ch===',' && !quoted) cols.push('');
    else cols[cols.length-1]+=ch;
  }
  return cols.map(s=>s.trim());
}

export function csvViews(raw) {
  const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim() && !line.trimStart().startsWith('#'));
  const totals = new Map();
  let countAt=-1;
  for (const line of lines) {
    const cols = parseCSV(line);
    const header = cols.findIndex(c=>/^(조회수|views|screenpageviews|화면조회수)$/i.test(c.replaceAll(' ','')));
    if(header>=0) {countAt=header;continue;}
    if(countAt<0) continue;
    const screen=cols.find(v=>/^(game|meme|fidget|toy)\/[a-zA-Z0-9_-]+$/.test(v));
    if (!screen) continue;
    const [group,key]=screen.split('/');
    if (group==='toy' && !['mallang','slime','wax'].includes(key)) continue;
    const n=Number(cols[countAt]?.replaceAll(',',''));
    if (!Number.isSafeInteger(n) || n<0) continue;
    const row=totals.get(screen)||{group,key,n:0};
    row.n+=n;
    totals.set(screen,row);
  }
  if (!totals.size) throw new QueryError('조회수(Views) 열과 game/ 또는 toy/ 등 앱의 화면 이름이 있는 CSV를 선택하세요.');
  return {rows:[...totals.values()].filter(r=>r.n>0)};
}

export function jsonPosts(raw) {
  let data;
  try {data=JSON.parse(raw.replace(/^\uFEFF/,''));}
  catch {throw new QueryError('받은 글 파일이 JSON 형식인지 확인하세요.');}
  const source=Array.isArray(data) ? data : data?.documents;
  if (!Array.isArray(source)) throw new QueryError('받은 글 목록을 선택하세요. 키 파일은 사용하지 않습니다.');
  const rows=[];
  for (const item of source) {
    if(!item || typeof item!=='object') continue;
    let doc=item.document || item;
    if (!doc.fields && doc.category) {
      const fields={};
      for(const k of ['category','text','toy','tab','ver','lang','platform']) fields[k]={stringValue:doc[k]||''};
      fields.created={timestampValue:doc.created};
      doc={fields};
    }
    const row=decodePost(doc);
    if(row)rows.push(row);
  }
  if (!rows.length && source.length && !source.every(r=>r?.readTime&&!r.document)) throw new QueryError('category, text, created가 포함된 글 배열을 선택하세요.');
  return {rows:rows.sort((a,b)=>Date.parse(b.created)-Date.parse(a.created))};
}
