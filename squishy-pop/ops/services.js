import { clientId, project, property } from './project.js';

const ga = 'https://analyticsdata.googleapis.com/v1beta/properties/' + property;
const store = 'projects/' + project + '/databases/(default)/documents';
export const analyticsScope = 'https://www.googleapis.com/auth/analytics.readonly';
export const firestoreScope = 'https://www.googleapis.com/auth/datastore';
const pageSize = 200;

export function sessionFrom(result) {
  const scopes = new Set((result.scope || '').split(' '));
  const seconds = Number(result.expires_in);
  if (!result.access_token || !Number.isFinite(seconds) || seconds <= 30) return null;
  return {
    token: result.access_token,
    expires: Date.now() + (Math.min(seconds,3600) - 30) * 1000,
    ga: scopes.has(analyticsScope), feedback: scopes.has(firestoreScope)
  };
}

export function authorize(done, fail) {
  const auth = window.google?.accounts?.oauth2;
  if (!auth) {
    fail('Google 로그인 화면을 불러오지 못했습니다. 인터넷 연결과 팝업 차단 설정을 확인하세요.');
    return;
  }
  const client = auth.initTokenClient({
    client_id: clientId,
    scope: 'openid ' + analyticsScope + ' ' + firestoreScope,
    include_granted_scopes: false,
    prompt: '',
    callback(result) {
      if (!result.access_token || result.error) {
        fail('Google에서 연결을 승인하지 않았습니다. 연결 안내에서 계정과 사이트 주소 설정을 확인하세요.');
        return;
      }
      const session = sessionFrom(result);
      if (session && (session.ga || session.feedback)) done(session);
      else fail('조회 권한이 선택되지 않았습니다. 필요한 항목을 허용한 후 다시 연결하세요.');
    },
    error_callback(error) {
      fail(error.type === 'popup_failed_to_open'
        ? '팝업을 허용하고 다시 연결하세요.'
        : '로그인 창이 닫혔습니다. 주소 오류가 표시됐다면 연결 안내의 Google 웹 주소 설정을 확인하세요.');
    }
  });
  client.requestAccessToken();
}

export function koreaDate(t = Date.now()) {
  return new Date(t + 9 * 3600000).toISOString().slice(0, 10);
}
export function range(days, now = Date.now()) {
  return { startDate: koreaDate(now - (days - 1) * 86400000), endDate: koreaDate(now) };
}

export class Expired extends Error {}
export class QueryError extends Error {}

async function request(url, body, session, signal) {
  if (Date.now() >= session.expires) throw new Expired();
  const timeout = new AbortController();
  const cancel = () => timeout.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, {once: true});
  const timer = setTimeout(cancel, 24000);
  try {
    const resp = await fetch(url, {
      method: body ? 'POST' : 'GET', headers: {Authorization: 'Bearer ' + session.token,
        ...(body ? {'Content-Type': 'application/json'} : {})},
      ...(body ? {body: JSON.stringify(body)} : {}), signal: timeout.signal,
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
    });
    if (resp.status === 401) throw new Expired();
    if (!resp.ok) {
      const problem = await resp.json().catch(() => null);
      const disabled = problem?.error?.details?.some(d => d.reason === 'SERVICE_DISABLED');
      const name = url.startsWith(ga) ? 'Google Analytics Data API' : 'Cloud Firestore API';
      if (disabled) throw new QueryError(name + '를 사용 설정한 후 새로고침하세요.');
      if (resp.status === 403) throw new QueryError(url.startsWith(ga)
        ? '이 Google 계정의 GA4 속성 뷰어 권한과 API 사용 설정을 확인하세요.'
        : '이 Google 계정의 Firestore 조회 권한을 확인하세요. 앱의 공개 읽기 규칙은 변경할 필요가 없습니다.');
      if (resp.status === 429) throw new QueryError('조회 한도를 초과했습니다. 잠시 후 다시 시도하세요.');
      throw new QueryError(name + ' 조회에 실패했습니다. (' + resp.status + ')');
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

async function table(session, signal, dates, dimensions, metrics, dimensionFilter) {
  if (!session.ga) throw new QueryError('Google 애널리틱스 조회를 허용한 후 다시 연결하세요.');
  const rows = [];
  let limited = false;
  let offset = 0;
  let timezone = '';
  let currency = '';
  let restricted = false;
  const requestBody = {
    dateRanges: [dates], dimensions: dimensions.map(name => ({name})), metrics: metrics.map(name => ({name})),
    ...(dimensionFilter ? {dimensionFilter} : {}), limit: '50000',
    orderBys: dimensions.map(dimensionName => ({dimension:{dimensionName}}))
  };
  do {
    const page = await request(ga + ':runReport', {...requestBody, offset: String(offset)}, session, signal);
    if ((dimensions.length && !page.dimensionHeaders) || !page.metricHeaders) throw new QueryError('GA4 보고서 형식을 확인할 수 없습니다.');
    limited ||= Boolean(page.metadata?.subjectToThresholding || page.metadata?.dataLossFromOtherRow || page.metadata?.samplingMetadatas?.length);
    timezone = page.metadata?.timeZone || timezone;
    currency = page.metadata?.currencyCode || currency;
    restricted ||= Boolean(page.metadata?.schemaRestrictionResponse?.activeMetricRestrictions?.length);
    if (!page.rows?.length) break;
    for (const row of page.rows) {
      rows.push({keys: (row.dimensionValues || []).map(d => d.value), values: row.metricValues.map(m => Number(m.value) || 0)});
    }
    offset += page.rows.length;
    if (offset >= Number(page.rowCount || 0)) break;
  } while (true);
  return {rows, limited, timezone, currency, restricted};
}

async function report(session, signal, dates, dimensions, metric, dimensionFilter) {
  const {rows, limited, timezone} = await table(session, signal, dates, dimensions, [metric], dimensionFilter);
  return {rows: rows.filter(r => r.values[0] > 0).map(r => [...r.keys, r.values[0]]), limited, timezone};
}

// 날짜별 값은 {YYYYMMDD: {이름: 값}} 형태로 돌려준다.
async function byDay(session, signal, dates, fields) {
  const {rows, ...info} = await table(session, signal, dates, ['date'], Object.values(fields));
  const days = {};
  const names = Object.keys(fields);
  for (const {keys: [day], values} of rows) {
    if (/^\d{8}$/.test(day)) days[day] = Object.fromEntries(names.map((name, i) => [name, values[i]]));
  }
  return {...info, days};
}
export const users = (session, signal, dates) => byDay(session, signal, dates,
  {active: 'activeUsers', fresh: 'newUsers', seconds: 'userEngagementDuration'});
export const rolling = (session, signal, dates) => byDay(session, signal, dates,
  {week: 'active7DayUsers', month: 'active28DayUsers'});
export async function revenue(session, signal, dates) {
  const fields = {total: 'totalRevenue', purchase: 'purchaseRevenue', ads: 'totalAdRevenue', payers: 'totalPurchasers', active: 'activeUsers'};
  // 기간 전체의 이용자와 결제자는 날짜별 값을 더하면 중복되므로 따로 조회한다.
  const [daily, whole] = await Promise.all([
    byDay(session, signal, dates, fields), table(session, signal, dates, [], Object.values(fields))]);
  const total = Object.fromEntries(Object.keys(fields).map((name, i) => [name, whole.rows[0]?.values[i] || 0]));
  return {...daily, total, limited: daily.limited || whole.limited};
}
// GA4에는 동시접속 지표가 없다. 같은 1분 안에 활동한 이용자 수의 최댓값으로 추정한다.
export async function minutes(session, signal, dates) {
  const {rows, ...info} = await table(session, signal, dates, ['dateHourMinute'], ['activeUsers']);
  const days = {}, hours = {};
  for (const {keys: [at], values: [n]} of rows) {
    if (!/^\d{12}$/.test(at)) continue;
    const day = at.slice(0, 8), hour = at.slice(0, 10);
    if (n > (days[day]?.peak || 0)) days[day] = {peak: n, at};
    hours[hour] = Math.max(hours[hour] || 0, n);
  }
  return {...info, days, hours};
}

export async function views(session, signal, dates) {
  const match = {fieldName: 'unifiedScreenName', stringFilter: {
    matchType:'FULL_REGEXP', value:'(game|meme|fidget|toy)/[a-zA-Z0-9_-]+'}};
  const result = await report(session,signal,dates,['date','unifiedScreenName'],'screenPageViews',{filter: match});
  const totals = new Map();
  const daily = {};
  for (const [day, screen, n] of result.rows) {
    if (!/^(game|meme|fidget|toy)\/[a-zA-Z0-9_-]+$/.test(screen)) continue;
    const [group, key] = screen.split('/');
    if (group === 'toy' && !['mallang','slime','wax'].includes(key)) continue;
    const entry = totals.get(screen) || {group,key,n:0};
    entry.n += n;
    totals.set(screen,entry);
    daily[day] = (daily[day] || 0) + n;
  }
  return {...result,rows:[...totals.values()],daily};
}

export async function selections(session, signal, dates) {
  if (!session.ga) throw new QueryError('애널리틱스 권한을 허용해야 디자인 선택 횟수가 표시됩니다.');
  const metadata = await request(ga + '/metadata',null,session,signal);
  const names = new Set(metadata.dimensions?.map(d=>d.apiName));
  const dimension = key => ['customEvent:'+key, 'customEvent:'+key+'[design_change]'].find(field=>names.has(field));
  const id = dimension('design_key');
  const legacy = ['toy','design_index'].map(dimension);
  const dims = id ? [id] : [];
  if (legacy.every(Boolean)) dims.push(...legacy);
  if (!dims.length) {
    throw new QueryError('GA4에서 design_key를 이벤트 범위 맞춤 측정기준으로 등록하세요. 이 값을 보내는 앱 버전부터 집계됩니다.');
  }
  const result = await report(session,signal,dates,dims,'eventCount',
    {filter:{fieldName:'eventName',stringFilter:{matchType:'EXACT',value:'design_change'}}});
  // A single report keeps events with both representations from counting twice.
  const totals = new Map();
  let missing = 0;
  for (const row of result.rows) {
    const n = row.at(-1);
    const match = id && /^(mallang|slime|wax)_(\d+)$/.exec(row[0]);
    const key = match ? match[1] : row[id ? 1 : 0];
    const index = match ? match[2] : row[id ? 2 : 1];
    if (!['mallang','slime','wax'].includes(key) || !/^\d+$/.test(index)) {
      missing += n;
      continue;
    }
    const code = key + '_' + Number(index);
    const entry = totals.get(code) || {group:key,key,index:Number(index),n:0};
    entry.n += n;
    totals.set(code,entry);
  }
  return {...result,rows:[...totals.values()],missing};
}

export function decodePost(doc) {
  const fields = doc?.fields;
  const str = (key,max) => String(fields?.[key]?.stringValue ?? '').slice(0,max);
  const created = fields?.created?.timestampValue;
  const category = str('category',24);
  const text = str('text',300);
  if (!['toy_request','feedback','bug'].includes(category) || !text || !Number.isFinite(Date.parse(created))) return null;
  return {category,text,created,toy:str('toy',40),tab:str('tab',20),ver:str('ver',16),lang:str('lang',8),platform:str('platform',16)};
}

export async function posts(session, signal, dates, cursor) {
  if (!session.feedback) throw new QueryError('Firestore 접근 권한을 허용한 후 다시 연결하세요.');
  const day = key => Date.parse(key + 'T00:00:00+09:00');
  const filter = (op,t) => ({fieldFilter:{field:{fieldPath:'created'},op,value:{timestampValue:new Date(t).toISOString()}}});
  const query = {
    from:[{collectionId:'feedback'}],
    select:{fields:['category','text','created','toy','tab','ver','lang','platform'].map(fieldPath=>({fieldPath}))},
    where:{compositeFilter:{op:'AND',filters:[
      filter('GREATER_THAN_OR_EQUAL',day(dates.startDate)),filter('LESS_THAN',day(dates.endDate)+86400000)
    ]}},
    orderBy:['created','__name__'].map(fieldPath=>({field:{fieldPath},direction:'DESCENDING'})),
    limit:pageSize+1
  };
  if (cursor) query.startAt = {before:false,values:[{timestampValue:cursor.created},{referenceValue:cursor.name}]};
  const response = await request('https://firestore.googleapis.com/v1/'+store+':runQuery',{structuredQuery:query},session,signal);
  if (!Array.isArray(response)) throw new QueryError('Firestore 응답을 확인할 수 없습니다.');
  const docs = response.map(r=>r.document).filter(Boolean);
  const last = docs[pageSize-1];
  const more = docs.length > pageSize ? {created:last.fields.created.timestampValue,name:last.name} : null;
  return {rows:docs.slice(0,pageSize).map(decodePost).filter(Boolean),more};
}
