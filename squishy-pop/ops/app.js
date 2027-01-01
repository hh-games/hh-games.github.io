import { clientId, project, property } from './project.js';
import { labels, designs } from './catalog.js';
import { authorize, koreaDate, range, views, selections, posts, users, rolling, revenue, minutes, QueryError, Expired } from './services.js?v=kpi1';
import {accountKey,remembered,remember,forget,subject,takeReturn,resume} from './connection.js?v=kpi1';
import { preview, csvViews, jsonPosts } from './local.js?v=kpi1';
import { el, svg } from './dom.js';
import { metrics, initial, compute, card, table, dayKeys, todayIn } from './kpi.js?v=kpi1';

if (window.self !== window.top) {
  document.body.replaceChildren('새 탭에서 운영 대시보드를 열어 주세요.');
  throw new Error('Embedded view disabled');
}
const returned=takeReturn();
const $=id=>document.getElementById(id);
const paths={
  key:'M12 3 4 6v6q0 6 8 10 8-4 8-10V6z M9 12l2 2 4-5',
  shield:'M12 3 4 6v6q0 6 8 10 8-4 8-10V6z M9 12l2 2 4-5',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9.3 9a2.8 2.8 0 1 1 4.6 2.1Q12 12 12 14 M12 17h.01',
  refresh:'M3 12a9 9 0 0 1 16-5l2 3 M21 4v6h-6 M21 13a9 9 0 0 1-16 4l-2-3 M3 20v-6h6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  arrow:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',close:'M6 6l12 12M18 6 6 18',
  out:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  file:'M5 11v9h14v-9M12 15V3m-5 5 5-5 5 5',
  views:'m3 17 6-7 4 4 8-9m-6 0h6v6M3 21h18',
  toy_request:'M3 9h18v4H3z M5 13v8h14v-8M12 9v12M12 9C-1 9 7-3 12 9 17-3 25 9 12 9Z',
  feedback:'M5 4h14q2 0 2 2v10q0 2-2 2H10l-6 4v-4q-1 0-1-2V6q0-2 2-2 M7 9h10M7 13h6',
  bug:'M6 13a6 6 0 0 1 12 0v2a6 6 0 0 1-12 0z M9 8V5q3-3 6 0v3 M2 7l4 4m12 0 4-4M2 14h4m12 0h4M3 21l4-3m10 0 4 3M12 13v8'
};
function draw(node,name) {
  const s=svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});
  s.append(svg('path',{d:paths[name]}));
  node.replaceChildren(s);
  return node;
}
const icon=name=>draw(el('i'),name);
document.querySelectorAll('[data-icon]').forEach(n=>draw(n,n.dataset.icon));
const number=n=>n.toLocaleString('ko-KR');
const stamp=(date)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(date));
const title=(obj,key)=>Object.hasOwn(obj,key)?obj[key]:key;
const groupNames={game:'미니게임',toy:'기본 장난감',meme:'ASMR',fidget:'피젯'};
const cats={toy_request:'장난감 추가',feedback:'의견·문의',bug:'버그 제보'};
const lang={ko:'한국어',en:'영어',es:'스페인어',pt:'포르투갈어',fr:'프랑스어',de:'독일어',ja:'일본어',zh_TW:'번체 중국어'};
const arts={'game/match3':'match3','toy/mallang':'cat','toy/slime':'slime','toy/wax':'waxball',
  'meme/tanghulu':'tanghulu','meme/orbeez':'orbeez','meme/kineticsand':'kineticsand',
  'meme/cottoncandy':'cottoncandy','meme/mochi':'mochi','fidget/keycap':'keycap',
  'fidget/popit':'popit','fidget/spinner':'spinner','mallang/1':'cat','mallang/8':'frog'};
const photos={...labels.toy,...labels.fidget,...labels.meme,...labels.game};
const rankLabel=row=>row.index===undefined ? title(labels[row.group],row.key)
  : designs[row.key]?.[row.index] || title(labels.toy,row.key)+' #'+row.index;
function context(post) {
  const [key,id] = post.toy.split(':');
  if (!key) return title(groupNames,post.tab) || '화면 정보 없음';
  const design = Object.hasOwn(designs,key) && /^\d+$/.test(id) ? designs[key][Number(id)] : '';
  return title(photos,key)+(design?' · '+design:'');
}

const presets=[1,7,28,90], maxDays=366, reports={users,rolling,revenue,minutes};
const daysIn=d=>Math.round((Date.parse(d.endDate)-Date.parse(d.startDate))/86400000)+1;
// 고정 일수 {days} 또는 직접 고른 {start,end}. end가 'now'면 조회할 때마다 오늘로 계산한다.
function periodError({start,end}) {
  if(end==='now') end=koreaDate();
  if(![start,end].every(d=>/^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)))) return '시작일과 종료일을 모두 고르세요.';
  if(start>end) return '시작일이 종료일보다 늦습니다.';
  if(end>koreaDate()) return '종료일은 오늘까지 고를 수 있습니다.';
  if(daysIn({startDate:start,endDate:end})>maxDays) return '한 번에 '+maxDays+'일까지 볼 수 있습니다.';
  return '';
}
function readPeriod(value) {
  const n=typeof value==='number'?value:value?.days;
  if(presets.includes(n)) return {days:n};
  if(!value?.start) return null;
  // now 기간은 날마다 길어지므로 한도를 넘어도 버리지 않는다. datesOf에서 시작일을 당긴다.
  const check=value.end==='now' && value.start<koreaDate() ? {start:koreaDate(),end:'now'} : value;
  return /^\d{4}-\d\d-\d\d$/.test(value.start) && !periodError(check) ? {start:value.start,end:value.end} : null;
}
function datesOf(p) {
  if(p.days) return range(p.days);
  if(p.end!=='now') return {startDate:p.start,endDate:p.end};
  const longest=range(maxDays);
  return {startDate:p.start<longest.startDate?longest.startDate:p.start,endDate:longest.endDate};
}
const prefKey='squishy.ops.view.v1';
let chosen=[...initial], focus=false, keptPeriod=null;
try {
  const saved=JSON.parse(localStorage.getItem(prefKey));
  if(Array.isArray(saved?.metrics)) chosen=Object.keys(metrics).filter(id=>saved.metrics.includes(id));
  focus=saved?.focus===true;
  keptPeriod=readPeriod(saved?.period);
} catch {}
let period=keptPeriod || {days:28}, customOpen=false;
let mode='demo', dates=datesOf(period), days=daysIn(dates), metric='views', kind='all', category='all';
let rankPage=0, postPage=0, moreBusy=false, session=null, expiryTimer, generation=0;
let controller=new AbortController(), data={}, updated='', connecting=false;
const busy=()=>Object.values(data).some(part=>part.pending);
const problem=error=>error instanceof QueryError ? error.message : '데이터를 불러오지 못했습니다. 네트워크를 확인하고 새로고침하세요.';
const partial=()=>Boolean(data.posts?.more);
const summaryKeys=['views', ...Object.keys(cats)];

function spark(series) {
  const graph=svg('svg',{class:'spark',viewBox:'0 0 104 34','aria-hidden':'true',preserveAspectRatio:'none'});
  const max=Math.max(...series,1);
  const line=series.map((v,i)=>(2+100*i/(series.length-1)).toFixed(2)+','+(31-28*v/max).toFixed(2)).join(' ');
  graph.append(svg('polygon',{points:'2,34 '+line+' 102,34',fill:'currentColor',opacity:'.09'}));
  graph.append(svg('polyline',{points:line,fill:'none',stroke:'currentColor','stroke-width':2.2,'stroke-linejoin':'round','stroke-linecap':'round'}));
  return graph;
}
function dailyValues(key) {
  if(days<2 || mode==='file') return [];
  const start=Date.parse(dates.startDate+'T00:00:00+09:00');
  const series=Array.from({length:Math.min(14,days)},()=>0);
  for(let i=0;i<days;i++) {
    const d=koreaDate(start+86400000*i);
    const n=key==='views'? (data.views.daily?.[d.replaceAll('-','')] || 0)
      : data.posts.rows.filter(p=>p.category===key && koreaDate(Date.parse(p.created))===d).length;
    series[Math.floor(i*series.length/days)]+=n;
  }
  return series;
}
function renderSummary() {
  $('summary').replaceChildren();
  for(const key of summaryKeys) {
    const isView=key==='views', state=isView?data.views:data.posts;
    const label=isView?'화면 조회':cats[key];
    const value=state.rows ? (isView?state.rows.reduce((s,r)=>s+r.n,0):state.rows.filter(r=>r.category===key).length) : null;
    const btn=el('button','box '+key+(value>9999?' wide':''));
    btn.append(icon(key),el('span','box-label',label));
    const count=el('strong','',state.pending?'…':value===null?'—':number(value)+(!isView&&partial()?'+':''));
    if(value!==null) count.append(el('small','',isView?'회':'건'));
    btn.append(count);
    if (value && days>1 && mode!=='file' && (isView||!partial())) btn.append(spark(dailyValues(key)));
    btn.title=isView?'화면 조회 순위 보기':label+' 글 보기';
    btn.onclick=()=>{
      if(isView) {
        $('metric').value='views';
        switchRanking();
      } else {
        category=key;
        postPage=0;
        $('post-search').value='';
        $('language').value='';
        renderInbox();
      }
      $(isView?'ranking':'inbox').scrollIntoView({block:'start'});
    };
    $('summary').append(btn);
  }
}
function saveView() {
  try {localStorage.setItem(prefKey,JSON.stringify({metrics:chosen,focus,period:keptPeriod}));} catch {}
}
function choose(ids) {
  chosen=Object.keys(metrics).filter(id=>ids.includes(id));
  saveView();
  loadMetrics();
  render();
}
function setFocus(on) {
  focus=on;
  saveView();
  render();
}
function renderMetrics() {
  $('kpis').hidden=mode==='file';
  $('summary').hidden=$('panels').hidden=focus && mode!=='file';
  $('focus').setAttribute('aria-pressed',String(focus));
  const pick=$('kpi-pick');
  if(!pick.children.length) for(const [id,m] of Object.entries(metrics)) {
    const btn=el('button','',m.name);
    btn.dataset.metric=id;btn.title=m.desc;
    btn.onclick=()=>choose(chosen.includes(id)?chosen.filter(x=>x!==id):[...chosen,id]);
    pick.append(btn);
  }
  for(const btn of pick.children) btn.setAttribute('aria-pressed',String(chosen.includes(btn.dataset.metric)));
  if(mode==='file') return;
  const keys=dayKeys(dates), results=chosen.map(id=>compute(id,data,keys));
  const used=[...new Set(chosen.flatMap(id=>metrics[id].needs))].map(name=>data[name]).filter(p=>p?.days);
  const today=todayIn(used[0]?.timezone);
  const list=$('kpi-list');
  if(chosen.length) list.replaceChildren(...chosen.map((id,i)=>card(id,results[i],today)));
  else empty(list,'위에서 볼 지표를 고르세요.');
  const notes=[];
  if(chosen.includes('mcu')) notes.push('MCU는 같은 1분 안에 활동이 기록된 이용자 수의 최댓값입니다. 실제 동시접속보다 적게 나올 수 있습니다.');
  if(days>1 && dates.endDate.replaceAll('-','')>=today) notes.push('오늘은 집계 중이라 평균에서 뺐습니다.');
  if(used.some(p=>p.limited)) notes.push('GA4에서 일부 데이터가 제한되거나 표본으로 집계되었습니다.');
  if(used.some(p=>p.restricted)) notes.push('이 계정은 GA4에서 매출 조회가 제한되어 있습니다.');
  if(used[0]?.timezone && used[0].timezone!=='Asia/Seoul') notes.push('GA4의 날짜 기준은 '+used[0].timezone+'입니다.');
  $('kpi-note').textContent=notes.join(' ');
  $('kpi-days').hidden=!chosen.length || !results.some(r=>r.series);
  $('kpi-table').replaceChildren(table(chosen,results,keys,today));
}
// 고른 지표에 필요한 보고서만 부른다. 이미 받은 것은 다시 부르지 않는다.
function loadMetrics() {
  if(mode!=='live') return;
  for(const name of new Set(chosen.flatMap(id=>metrics[id].needs))) if(!data[name]) {
    data[name]={pending:true};
    fetchPart(name,reports[name],generation);
  }
}
function chips(container,choices,value,onChange) {
  container.replaceChildren();
  for(const [key,label] of Object.entries(choices)) {
    const btn=el('button','',label);
    btn.setAttribute('aria-pressed',String(value===key));
    btn.onclick=()=>onChange(key);
    container.append(btn);
  }
}
function pagination(container,n,size,page,onChange) {
  const length=Math.ceil(n/size);
  container.replaceChildren();
  if(!length) return;
  container.append(el('span','',number(page*size+1)+'–'+number(Math.min((page+1)*size,n))+' / '+number(n)+'개'));
  if(length===1) return;
  const tools=el('div');
  for(const delta of [-1,1]) {
    const btn=el('button');
    btn.setAttribute('aria-label',delta<0?'이전 페이지':'다음 페이지');
    btn.append(icon(delta<0?'prev':'arrow'));
    btn.disabled=page+delta<0 || page+delta>=length;
    btn.onclick=()=>onChange(page+delta);
    tools.append(btn);
    if(delta===-1) tools.append(el('span','',(page+1)+' / '+length));
  }
  container.append(tools);
}
function empty(container,message,guide=false) {
  const panel=el('div','empty',message);
  if(guide) {
    const btn=el('button','link','연결 안내 보기');
    btn.onclick=()=>$('guide').showModal();
    panel.append(btn);
  }
  container.replaceChildren(panel);
}
const norm=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s/g,'');
function renderRanking() {
  const state=data[metric], design=metric==='designs';
  $('rank-caption').textContent=design?'디자인을 직접 선택한 횟수':'게임과 장난감 화면을 연 횟수';
  chips($('groups'),design?labels.toy:{all:'전체',...groupNames},kind,k=>{
    kind=k;rankPage=0;renderRanking();
  });
  const list=$('ranking-list');
  list.replaceChildren();
  $('rank-pager').replaceChildren();
  $('rank-note').textContent='';
  if(!state.rows) return empty(list,state.pending?'순위를 불러오는 중…':state.error,mode==='live'&&!state.pending);
  const rows=state.rows.filter(r=>kind==='all'||r.group===kind).sort((a,b)=>b.n-a.n||rankLabel(a).localeCompare(rankLabel(b),'ko'));
  const q=norm($('rank-search').value);
  let position=1;
  const filtered=rows.map((row,i)=>{
    if(i && rows[i-1].n!==row.n) position=i+1;
    return {...row,position};
  }).filter(r=>norm(rankLabel(r)+' '+r.key+' '+(groupNames[r.group]||'')).includes(q));
  const notes=[];
  if(state.limited) notes.push('GA4에서 일부 데이터가 제한되거나 표본으로 집계되었습니다.');
  if(state.timezone && state.timezone!=='Asia/Seoul') notes.push('GA4의 날짜 기준은 '+state.timezone+'입니다.');
  if(state.missing) notes.push('종류와 번호를 확인할 수 없는 선택 '+number(state.missing)+'회는 순위에서 제외했습니다.');
  $('rank-note').textContent=notes.join(' ');
  if(!filtered.length) {
    if(q) return empty(list,'검색 결과가 없습니다.');
    if(!design) return empty(list,'이 기간에 집계된 화면 조회가 없습니다.');
    const toy=labels.toy[kind] || '장난감';
    return empty(list,'이 기간에 집계된 '+toy+' 디자인 선택 기록이 없습니다. '+
      '앱 3.51부터 직접 고른 디자인을 집계합니다. 처음 반영되기까지 24~48시간이 걸릴 수 있습니다.');
  }
  for(const r of filtered.slice(rankPage*6,rankPage*6+6)) {
    const drill=r.group==='toy' && mode!=='file';
    const row=el(drill?'button':'div','row'+(drill?' drill':''));
    const name=rankLabel(r);
    const art=el('div','art '+r.group);
    const photo=arts[r.group+'/'+(design?r.index:r.key)];
    if(photo) {
      const img=el('img');img.alt='';img.src='../../img/squishy-pop/'+photo+'.png';
      art.append(img);
    } else art.textContent=Array.from(name)[0]||'·';
    const desc=el('div','rank-name');
    const title=el('b','',name);
    const sub=el('small','',design?labels.toy[r.key]:drill?'디자인별 보기':groupNames[r.group]);
    if(drill) {
      sub.append(icon('arrow'));
      row.onclick=()=>{
        kind=r.key;
        metric='designs';
        $('metric').value=metric;
        $('rank-search').value='';
        rankPage=0;
        renderRanking();
      };
    }
    title.append(sub);
    const bar=svg('svg',{class:'bar',viewBox:'0 0 100 5',preserveAspectRatio:'none','aria-hidden':'true'});
    bar.append(svg('rect',{x:0,y:0,width:(r.n/rows[0].n*100).toFixed(4),height:5,rx:1.5,
      fill:r.position<=3?'#7960ed':'#b0a3f1'}));
    desc.append(title,bar);
    row.append(el('span','pos'+(r.position<4?' top3':''),r.position),art,desc,el('span','count',number(r.n)+'회'));
    list.append(row);
  }
  pagination($('rank-pager'),filtered.length,6,rankPage,p=>{rankPage=p;renderRanking();});
}

function openPost(post) {
  const holder=$('detail-body');
  const info=el('div','detail-meta');
  info.append(el('span','tag '+post.category,cats[post.category]),el('span','',koreaDate(Date.parse(post.created))+' '+stamp(post.created).slice(-5)+' KST'));
  const dl=el('dl');
  for(const [k,v] of [['관련 화면',context(post)],['언어',title(lang,post.lang)],['앱 버전',post.ver],['플랫폼',post.platform]]) {
    dl.append(el('dt','',k),el('dd','',v || '—'));
  }
  $('detail-title').textContent=mode==='demo'?'받은 글 예시':'받은 글';
  holder.replaceChildren(info,el('p','body-text',post.text),dl);
  $('detail').showModal();
}
function renderInbox() {
  const state=data.posts;
  const list=$('post-list');
  list.replaceChildren();
  $('post-pager').replaceChildren();
  $('load-more').hidden=!state.more;
  $('load-more').disabled=moreBusy;
  $('load-more').textContent=moreBusy?'불러오는 중…':'이전 글 더 불러오기';
  $('post-note').textContent=state.moreError || (state.more?'요약과 검색은 지금까지 불러온 글을 기준으로 합니다.':'');
  $('posts-caption').textContent=state.rows?'최신순 · '+number(state.rows.length)+'건'+(state.more?' 불러옴':''):'접수 시간 기준 · 최신순';
  chips($('categories'),{all:'전체',...cats},category,k=>{category=k;postPage=0;renderInbox();});
  if(!state.rows) return empty(list,state.pending?'받은 글을 불러오는 중…':state.error,mode==='live'&&!state.pending);
  const q=norm($('post-search').value);
  const locale=$('language').value;
  const filtered=state.rows.filter(p=>(category==='all'||category===p.category)&&(!locale||p.lang===locale)
    && norm([p.text,context(p),p.ver,p.lang,p.platform].join(' ')).includes(q));
  if(!filtered.length) return empty(list,q||locale?'조건에 맞는 글이 없습니다.':'이 기간에 받은 글이 없습니다.');
  for(const p of filtered.slice(postPage*5,postPage*5+5)) {
    const row=el('button','row post '+p.category);
    const left=el('div','post-meta');
    left.append(el('span','tag',cats[p.category]),el('span','',context(p)+' · '+(title(lang,p.lang)||'—')));
    row.append(left,el('span','time',stamp(p.created)),el('span','excerpt',p.text),icon('arrow'));
    row.onclick=()=>openPost(p);
    list.append(row);
  }
  pagination($('post-pager'),filtered.length,5,postPage,p=>{postPage=p;renderInbox();});
}

function render() {
  const file=mode==='file', demo=mode==='demo';
  document.body.dataset.mode=mode;
  const noData=!data.views.rows && !data.posts.rows && !data.designs.rows;
  $('mode').textContent=demo?'미리보기':file?'로컬 파일':busy()?'조회 중':noData?'권한 확인':'Google 연결됨';
  $('mode').className='mode '+(demo?'':noData?'pending':'live');
  $('range').textContent=file?'선택한 파일의 전체 기간':dates.startDate.replaceAll('-','.')+' – '+dates.endDate.replaceAll('-','.')+(period.end==='now'?' (now)':'')+' · 한국 시간'+(updated?' · '+updated+' 조회':'');
  $('bannertext').textContent=demo?'예시 데이터입니다. Google로 연결하면 이 브라우저에서 계정을 기억합니다. 공용 PC에서는 사용 후 연결을 종료하세요.'
    :file?'선택한 파일을 이 탭에서 보고 있습니다.':'Google에서 직접 불러옵니다. 사용을 마치면 연결을 종료하세요.';
  $('upload').hidden=!demo;
  $('banner').hidden=mode==='live' && !noData;
  $('end').hidden=demo && !remembered();
  $('end').querySelector('span').textContent=file?'파일 닫기':'연결 종료';
  $('connect').hidden=mode==='live'&&!noData && !data.views.error && !data.posts.error;
  $('connect').disabled=connecting;
  $('connect').querySelector('span').textContent=connecting?'연결 중…':mode==='live'?'다시 연결':'Google로 연결';
  for(const btn of $('days').children) {
    btn.setAttribute('aria-pressed',String(btn.id==='custom-open'?!period.days:Number(btn.dataset.day)===period.days));
    btn.disabled=file;
  }
  $('custom').hidden=file || !customOpen;
  $('custom-open').setAttribute('aria-expanded',String(!$('custom').hidden));
  $('refresh').disabled=file || busy() || moreBusy;
  $('metric').disabled=file;
  renderMetrics();renderSummary();renderRanking();renderInbox();
}
function reset() {
  generation++;
  connecting=false;
  controller.abort();
  controller=new AbortController();
  data={};moreBusy=false;updated='';
  $('notice').textContent='';
  $('detail').close();$('detail-body').replaceChildren();
  for (const id of ['rank-search','post-search','language','csv','json']) $(id).value='';
  category='all';rankPage=0;postPage=0;
}
function end(message='') {
  waitingOnline=false;
  clearTimeout(expiryTimer);
  session=null;mode='demo';connecting=false;
  metric='views';kind='all';$('metric').value=metric;
  reload();
  $('notice').textContent=message;
}
function switchRanking() {
  metric=$('metric').value;
  kind=metric==='views'?'all':'mallang';
  rankPage=0;$('rank-search').value='';renderRanking();
}
function useResult(name,result) {
  data[name]=result;
  if(!busy() && !Object.values(data).every(part=>part.error)) {
    updated=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(new Date());
  }
  render();
}
async function fetchPart(name,load,run) {
  try {
    const result=await load(session,controller.signal,dates);
    if(run===generation) useResult(name,result);
  } catch(error) {
    if(run!==generation) return;
    if(error instanceof Expired) return renew();
    useResult(name,{error:problem(error)});
  }
}
async function loadMore() {
  if(moreBusy || !data.posts.more || mode!=='live')return;
  const run=generation;
  moreBusy=true;
  renderInbox();
  try {
    const result=await posts(session,controller.signal,dates,data.posts.more);
    if(run!==generation)return;
    data.posts={rows:data.posts.rows.concat(result.rows),more:result.more};
  } catch(error) {
    if(run!==generation)return;
    if(error instanceof Expired)return renew();
    data.posts.moreError=problem(error);
  } finally {
    if(run===generation) {moreBusy=false;render();}
  }
}
function reload() {
  reset();dates=datesOf(period);days=daysIn(dates);
  if(mode==='demo') data=preview(dates);
  if(mode==='live') {
    data={views:{pending:true},designs:{pending:true},posts:{pending:true}};
    fetchPart('views',views,generation);
    fetchPart('designs',selections,generation);
    fetchPart('posts',posts,generation);
    loadMetrics();
  }
  render();
}

let resuming=false, lastRefresh=0, waitingOnline=false;
const retry='Google에서 계정 확인이 필요합니다. Google로 연결을 눌러 주세요.';
function renew() {
  if(resuming)return;
  waitingOnline=!navigator.onLine;
  if(waitingOnline || (session && document.hidden)) {
    if(session)session.expires=0;
    $('notice').textContent='화면과 네트워크가 복구되면 Google 연결을 갱신합니다.';
    return;
  }
  if(Date.now()-lastRefresh<60000)return end(retry);
  resuming=resume(period,metric);
  if(resuming) {
    controller.abort();
    $('notice').textContent='Google 연결을 갱신하고 있습니다.';
  } else end(retry);
}
function connected(s) {
  waitingOnline=false;
  session=s;mode='live';
  clearTimeout(expiryTimer);
  expiryTimer=setTimeout(renew,Math.max(0,s.expires-Date.now()));
  reload();
}
$('connect').onclick=()=>{
  const serial=generation;
  connecting=true;
  $('notice').textContent='';
  const failure=message=>{
    connecting=false;
    if(serial===generation) {
      const setup=el('button','link','주소와 권한 설정 보기');
      setup.onclick=()=>{
        $('setup').open=true;
        $('guide').showModal();
        $('client-link').focus();
      };
      $('notice').replaceChildren(message+' ',setup);
    }
    render();
  };
  render();
  try {
    authorize(async s=>{
      const id=await subject(s);
      if(serial!==generation)return;
      connecting=false;
      const saved=remember(id,s);
      connected(s);
      if(!saved)$('notice').textContent='현재 탭에서 연결했습니다. 자동 연결에는 계정 확인과 사이트 저장소가 필요합니다.';
    },failure);
  } catch {failure('Google 로그인을 시작할 수 없습니다. 연결 안내를 확인하세요.');}
};
$('end').onclick=()=>{
  if(mode!=='file')forget();
  end('표시하던 데이터를 지웠습니다. 지금은 예시 화면입니다.');
};
$('refresh').onclick=reload;
$('load-more').onclick=loadMore;
$('metric').onchange=switchRanking;
$('rank-search').oninput=()=>{rankPage=0;renderRanking();};
$('post-search').oninput=$('language').onchange=()=>{postPage=0;renderInbox();};
for(const [code,name] of Object.entries(lang)) $('language').add(new Option(name,code));
function setPeriod(next) {
  period=next;
  try {sessionStorage.setItem('squishy.ops.days',JSON.stringify(period));} catch {}
  // 날짜를 고정한 기간은 이 탭에서만, 오늘까지 따라가는 기간은 다음 방문에도 쓴다.
  if(period.days || period.end==='now') {keptPeriod=period;saveView();}
  reload();
}
for(const btn of document.querySelectorAll('[data-day]')) btn.onclick=()=>{
  customOpen=false;
  if(period.days===Number(btn.dataset.day)) return render();
  setPeriod({days:Number(btn.dataset.day)});
};
function fillCustom({startDate,endDate},now=false) {
  $('now').checked=$('to').disabled=now;
  $('from').value=startDate;$('to').value=endDate;
  $('from').max=$('to').max=koreaDate();
  $('custom-error').textContent='';
}
$('custom-open').onclick=()=>{
  customOpen=!customOpen;
  fillCustom(dates,period.end==='now');
  render();
};
function applyCustom() {
  const next={start:$('from').value,end:$('now').checked?'now':$('to').value}, message=periodError(next);
  $('custom-error').textContent=message;
  if(!message) setPeriod(next);
}
$('now').onchange=()=>{
  $('to').disabled=$('now').checked;
  if($('now').checked) $('to').value=koreaDate();
  applyCustom();
};
$('custom').onsubmit=event=>{event.preventDefault();applyCustom();};
for(const btn of document.querySelectorAll('[data-quick]')) btn.onclick=()=>{
  const day=86400000, today=Date.parse(koreaDate()), iso=t=>new Date(t).toISOString().slice(0,10);
  const now=new Date(today), monday=today-(now.getUTCDay()+6)%7*day, first=n=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+n,1);
  const [start,end]={yesterday:[today-day,today-day],week:[monday,today],lastweek:[monday-7*day,monday-day],
    month:[first(0),today],lastmonth:[first(-1),first(0)-day]}[btn.dataset.quick];
  fillCustom({startDate:iso(start),endDate:iso(end)},['week','month'].includes(btn.dataset.quick));
  applyCustom();
};
$('kpi-all').onclick=()=>choose(Object.keys(metrics));
$('kpi-core').onclick=()=>choose(['dau','mcu']);
$('focus').onclick=()=>setFocus(!focus);
$('help').onclick=$('method').onclick=()=>$('guide').showModal();
$('upload').onclick=()=>{$('file-error').textContent='';$('import').showModal();};
$('open-files').onclick=async()=>{
  const csv=$('csv').files[0],json=$('json').files[0],serial=generation;
  const error=$('file-error');
  if(!csv && !json){error.textContent='조회할 파일을 하나 이상 선택하세요.';return;}
  if((csv?.size||0)+(json?.size||0)>10485760){error.textContent='파일 크기 합계가 10MB를 넘습니다.';return;}
  try {
    const local={
      views:csv?csvViews(await csv.text()):{error:'화면 조회 CSV를 선택하지 않았습니다.'},
      posts:json?jsonPosts(await json.text()):{error:'받은 글 JSON을 선택하지 않았습니다.'},
      designs:{error:'디자인 선택은 Google 연결에서 확인할 수 있습니다.'}
    };
    if(serial!==generation||!$('import').open)return;
    mode='file';$('import').close();reset();
    metric='views';kind='all';$('metric').value=metric;
    data=local;render();
  } catch(e){error.textContent=e instanceof QueryError?e.message:'파일을 읽을 수 없습니다.';}
};
for(const button of document.querySelectorAll('[data-close]')) button.onclick=()=>button.closest('dialog').close();
$('detail').onclose=()=>$('detail-body').replaceChildren();
$('import').onclose=()=>{$('csv').value='';$('json').value='';};
for(const anchor of document.querySelectorAll('nav a')) anchor.onclick=()=>{
  if(focus && ['#ranking','#inbox'].includes(anchor.hash)) setFocus(false);
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('selected',a===anchor));
};
$('ga-link').href='https://analytics.google.com/analytics/web/#/p'+property+'/reports/intelligenthome';
$('store-link').href='https://console.firebase.google.com/project/'+project+'/firestore/databases/-default-/data/~2Ffeedback';
$('client-link').href='https://console.cloud.google.com/auth/clients/'+clientId+'?project='+project;
$('data-link').href='https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com?project='+project;
$('firestore-link').href='https://console.cloud.google.com/apis/library/firestore.googleapis.com?project='+project;
window.addEventListener('pagehide',()=>{
  if(mode!=='demo'||connecting)end();
  resuming=false;
});
window.addEventListener('storage',event=>{
  if((event.key===accountKey || event.key===null) && (session || connecting))
    end('다른 탭에서 계정 연결이 변경되었습니다.');
});
// 화면을 켜 둔 채 날짜가 바뀌면 오늘까지 보는 기간을 새 날짜로 다시 조회한다.
function followToday() {
  if(mode==='file' || connecting || resuming || moreBusy || document.hidden || document.querySelector('dialog[open]')) return;
  const next=datesOf(period);
  if(next.startDate===dates.startDate && next.endDate===dates.endDate) return;
  reload();
  if(period.end==='now' && $('now').checked) $('to').value=dates.endDate;
  $('from').max=$('to').max=koreaDate();
}
setInterval(followToday,30000);
document.addEventListener('visibilitychange',followToday);
function checkExpiry() {
  if(waitingOnline || (session && Date.now()>=session.expires))renew();
}
document.addEventListener('visibilitychange',checkExpiry);
window.addEventListener('online',checkExpiry);
window.addEventListener('pageshow',event=>{
  if(event.persisted && remembered() && !session)renew();
});
async function start() {
  try {
    period=readPeriod(JSON.parse(sessionStorage.getItem('squishy.ops.days'))) || period;
  } catch {}
  reload();
  if(returned?.session) {
    connecting=true;
    render();
    $('notice').textContent='Google 계정을 확인하고 있습니다.';
    const serial=generation;
    const id=await subject(returned.session);
    if(serial!==generation)return;
    connecting=false;
    const a=remembered();
    if(!id || id!==a?.sub)return end(retry);
    const s=returned.session;
    s.ga=s.ga && a.ga;
    s.feedback=s.feedback && a.feedback;
    if(!s.ga && !s.feedback)return end(retry);
    period=readPeriod(returned.period) || period;
    if(returned.metric==='designs') {
      metric='designs'; kind='mallang'; $('metric').value=metric;
    }
    lastRefresh=Date.now();
    connected(s);
  } else if(returned?.failed)end(retry);
  else if(remembered())renew();
}
const sdk=document.createElement('script');
sdk.src='https://accounts.google.com/gsi/client';
document.head.append(sdk);
start();
