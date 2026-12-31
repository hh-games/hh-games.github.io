import {el,svg} from './dom.js';

// needs: 조회할 GA4 보고서 묶음. 고른 지표에 필요한 묶음만 불러온다.
export const metrics={
  dau:{name:'DAU',desc:'하루 이용자',needs:['users']},
  wau:{name:'WAU',desc:'최근 7일 이용자',needs:['rolling']},
  mau:{name:'MAU',desc:'최근 28일 이용자',needs:['rolling']},
  mcu:{name:'MCU',desc:'최고 동시접속 추정',needs:['minutes']},
  fresh:{name:'신규 이용자',desc:'처음 실행한 이용자',needs:['users']},
  stick:{name:'DAU/MAU',desc:'재방문 비율',needs:['users','rolling']},
  time:{name:'이용 시간',desc:'하루 1인당',needs:['users']},
  revenue:{name:'매출',desc:'결제와 광고 합계',needs:['revenue']},
  arpu:{name:'ARPU',desc:'이용자 1인당 매출',needs:['revenue']},
  arppu:{name:'ARPPU',desc:'결제자 1인당 결제액',needs:['revenue']}
};
export const initial=['dau','mau','mcu','arpu'];

const count=n=>Math.round(n).toLocaleString('ko-KR')+'명';
const average=n=>(n<10?Math.round(n*10)/10:Math.round(n)).toLocaleString('ko-KR')+'명';
const percent=n=>(n*100).toFixed(1)+'%';
const duration=n=>{
  const s=Math.round(n);
  return s<60?s+'초':s<3600?Math.floor(s/60)+'분 '+s%60+'초':Math.floor(s/3600)+'시간 '+Math.floor(s%3600/60)+'분';
};
function money(code) {
  try {
    const f=new Intl.NumberFormat('ko-KR',{style:'currency',currency:code,maximumFractionDigits:code==='KRW'?1:3});
    return n=>f.format(n);
  } catch {return n=>n.toLocaleString('ko-KR',{maximumFractionDigits:3});}
}
export const dayText=key=>key.slice(4,6)+'.'+key.slice(6,8)+(key.length>=10?' '+key.slice(8,10)+':'+(key.slice(10,12)||'00'):'');
export function dayKeys({startDate,endDate}) {
  const keys=[];
  for(let t=Date.parse(startDate);t<=Date.parse(endDate);t+=86400000) keys.push(new Date(t).toISOString().slice(0,10).replaceAll('-',''));
  return keys;
}
export function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:timeZone||'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replaceAll('-','');
}
const sum=list=>list.reduce((a,b)=>a+b,0);
const top=series=>series.reduce((a,b)=>(b.v??-1)>(a?.v??-1)?b:a,null);

// 결과: {value, sub, format, series:[{key,v}]}. 불러오는 중이면 pending, 실패하면 error.
export function compute(id,data,keys) {
  const parts=metrics[id].needs.map(name=>data[name]);
  if(parts.some(p=>!p||p.pending)) return {pending:true};
  const failed=parts.find(p=>p.error);
  if(failed) return {error:failed.error};
  const [part]=parts, today=todayIn(part.timezone), single=keys.length===1;
  const line=f=>keys.map(key=>({key,v:key>today?null:f(part.days[key]||{},key)}));
  // 오늘은 아직 집계 중이고 첫 기록 전에는 앱이 없었으므로 평균에서 뺀다.
  const full=series=>{
    const from=series.findIndex(p=>p.v>0);
    if(from<0) return [];
    const done=series.slice(from).filter(p=>p.key<today && p.v!==null);
    return done.length?done:series.slice(from).filter(p=>p.v!==null);
  };
  const people=(series,label)=>{
    const days=full(series), best=top(series);
    if(single||!days.length) return {value:count(series.at(-1).v||0),sub:series.at(-1).key>=today?'오늘 집계 중':'',series,format:count};
    return {value:average(sum(days.map(p=>p.v))/days.length),series,format:count,
      sub:label+' '+days.length+'일 평균 · 최고 '+count(best.v)+' ('+dayText(best.key)+')'};
  };
  if(id==='dau') return people(line(d=>d.active||0),'');
  if(id==='wau'||id==='mau') {
    const series=line(d=>d[id==='wau'?'week':'month']||0), last=series.filter(p=>p.v!==null).at(-1), best=top(series);
    return {value:count(last?.v||0),series,format:count,
      sub:last?dayText(last.key)+' 기준'+(single?'':' · 최고 '+count(best.v)+' ('+dayText(best.key)+')'):''};
  }
  if(id==='mcu') {
    const series=line(d=>d.peak||0), best=top(series);
    const at=best?.v>0?dayText(part.days[best.key].at):'', days=full(series);
    // 하루만 볼 때는 시간대별 최고 접속을 그린다.
    const hours=single?Array.from({length:24},(_,h)=>keys[0]+String(h).padStart(2,'0'))
      .filter(h=>keys[0]<today||h<=(Object.keys(part.hours).sort().at(-1)||''))
      .map(key=>({key,v:part.hours[key]||0})):series;
    return {value:count(best?.v||0),series:hours,format:count,
      sub:at?at+(single?'':' · 하루 최고의 평균 '+average(sum(days.map(p=>p.v))/days.length)):'기록 없음'};
  }
  if(id==='fresh') {
    const series=line(d=>d.fresh||0), days=full(series);
    return {value:count(sum(series.map(p=>p.v||0))),series,format:count,
      sub:single||!days.length?'':'기간 합계 · 하루 평균 '+average(sum(days.map(p=>p.v))/days.length)};
  }
  if(id==='stick') {
    const series=line((d,key)=>{
      const month=parts[1].days[key]?.month;
      return month?(d.active||0)/month:null;
    }), days=full(series);
    return {value:days.length?percent(sum(days.map(p=>p.v))/days.length):'—',series,format:percent,
      sub:single?'':'하루 비율의 평균'};
  }
  if(id==='time') {
    const series=line(d=>d.active?d.seconds/d.active:null);
    const done=full(series).map(p=>part.days[p.key]);
    const active=sum(done.map(d=>d.active));
    return {value:active?duration(sum(done.map(d=>d.seconds))/active):'—',series,format:duration,sub:'앱을 화면에 띄운 시간'};
  }
  const cash=money(part.currency), all=part.total;
  if(id==='revenue') return {value:cash(all.total),series:line(d=>d.total||0),format:cash,
    sub:all.total?'결제 '+cash(all.purchase)+' · 광고 '+cash(all.ads):'GA4에 기록된 매출이 없습니다'};
  if(id==='arpu') return {value:all.active?cash(all.total/all.active):'—',series:line(d=>d.active?d.total/d.active:null),format:cash,
    sub:'기간 매출 ÷ 이용자 '+count(all.active)+(single?'':' · 그래프는 하루 기준')};
  return {value:all.payers?cash(all.purchase/all.payers):'—',series:line(d=>d.payers?d.purchase/d.payers:null),format:cash,
    sub:all.payers?'결제자 '+count(all.payers):'결제한 이용자가 없습니다'};
}

function ceiling(n) {
  if(!(n>0)) return 1;
  const unit=10**Math.floor(Math.log10(n));
  return [1,1.5,2,3,4,5,6,8,10].find(k=>k*unit>=n*.9999)*unit;
}
function chart(name,{series,format},today) {
  const box=el('div','plot'), max=ceiling(Math.max(...series.map(p=>p.v||0)));
  const x=i=>100*i/(series.length-1), y=v=>100-100*v/max;
  const graph=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'});
  for(const h of [0,50,100]) graph.append(svg('line',{x1:0,x2:100,y1:h,y2:h,class:'grid'}));
  let path='', area='', open=-1;
  series.forEach((p,i)=>{
    if(p.v===null) return;
    const start=!i||series[i-1].v===null, stop=i===series.length-1||series[i+1].v===null;
    if(start) open=i;
    path+=(start?'M':'L')+x(i).toFixed(2)+' '+y(p.v).toFixed(2);
    if(start&&stop) path+='h0';
    area+=(start?'M'+x(i).toFixed(2)+' 100':'')+'L'+x(i).toFixed(2)+' '+y(p.v).toFixed(2)+(stop&&open>=0?'V100Z':'');
  });
  graph.append(svg('path',{d:area,class:'area'}),svg('path',{d:path,class:'line'}));
  const cross=el('span','cross'), dot=el('span','dot'), tip=el('span','tip');
  const canvas=el('div','canvas');
  canvas.append(graph,cross,dot,tip);
  canvas.tabIndex=0;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',name+' 그래프. 좌우 화살표로 값을 봅니다.');
  let at=-1;
  const show=i=>{
    at=Math.max(0,Math.min(series.length-1,i));
    const p=series[at];
    cross.style.left=dot.style.left=x(at)+'%';
    dot.style.top=y(p.v||0)+'%';
    dot.hidden=p.v===null;
    tip.replaceChildren(el('b','',p.v===null?'기록 없음':format(p.v)),el('span','',dayText(p.key)+(p.key===today?' 집계 중':'')));
    tip.className='tip '+(x(at)>50?'left':'right');
    tip.style.left=x(at)+'%';
    canvas.classList.add('on');
  };
  canvas.onpointermove=canvas.onpointerdown=e=>{
    const r=canvas.getBoundingClientRect();
    show(Math.round((e.clientX-r.left)/r.width*(series.length-1)));
  };
  canvas.onpointerleave=canvas.onblur=()=>canvas.classList.remove('on');
  canvas.onfocus=()=>{if(canvas.matches(':focus-visible'))show(at<0?series.length-1:at);};
  canvas.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(step){e.preventDefault();show((at<0?series.length-1:at)+step);}
  };
  const axis=el('div','axis');
  axis.append(el('span','',dayText(series[0].key)),el('span','',dayText(series.at(-1).key)));
  box.append(el('span','scale',format(max)),canvas,axis);
  return box;
}
export function card(id,result,today) {
  const {name,desc}=metrics[id], box=el('article','kpi'), head=el('div','kpi-head');
  head.append(el('h3','',name),el('span','',desc));
  box.append(head);
  if(result.pending||result.error) {
    box.append(el('p','kpi-state',result.pending?'불러오는 중…':result.error));
    return box;
  }
  box.append(el('strong','',result.value),el('p','kpi-sub',result.sub));
  if(result.series.length>1 && result.series.some(p=>p.v>0)) box.append(chart(name,result,today));
  return box;
}
export function table(ids,results,keys,today) {
  const node=el('table'), head=el('tr');
  head.append(el('th','','날짜'),...ids.map(id=>el('th','',metrics[id].name)));
  const top=el('thead'), body=el('tbody');
  top.append(head);
  const maps=results.map(r=>new Map((r.series||[]).map(p=>[p.key,p.v])));
  for(const key of [...keys].reverse()) {
    const row=el('tr'), th=el('th','',dayText(key)+(key===today?' 집계 중':''));
    th.scope='row';
    row.append(th,...results.map((r,i)=>{
      // 하루 조회의 MCU는 시간대별 그래프라 표에는 그날 최고값을 쓴다.
      if(ids[i]==='mcu'&&keys.length===1&&r.value) return el('td','',r.value);
      const v=maps[i].get(key);
      return el('td','',v===undefined||v===null?'—':r.format(v));
    }));
    body.append(row);
  }
  node.append(top,body);
  return node;
}
