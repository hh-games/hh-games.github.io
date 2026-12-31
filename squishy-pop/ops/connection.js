import {clientId} from './project.js';
import {analyticsScope, firestoreScope, sessionFrom} from './services.js?v=kpi1';

export const accountKey='squishy.ops.account.v1';
const pendingKey='squishy.ops.return.v1';
const callback='https://hh-games.github.io/squishy-pop/ops/';
const eligible=location.origin===new URL(callback).origin && window.self===window.top;

export function remembered() {
  try {
    const a=JSON.parse(localStorage.getItem(accountKey));
    if(eligible && /^\d{5,64}$/.test(a?.sub) && (a.ga||a.feedback))return a;
  } catch {}
  return null;
}
export function forget() {
  try { localStorage.removeItem(accountKey); sessionStorage.removeItem(pendingKey); } catch {}
}
export async function subject(session) {
  if(!eligible)return null;
  try {
    const response=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{
      headers:{Authorization:'Bearer '+session.token},cache:'no-store',credentials:'omit',
      redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)
    });
    if(response.ok) {
      const {sub}=await response.json();
      if(typeof sub==='string' && /^\d{5,64}$/.test(sub))return sub;
    }
  } catch {}
  return null;
}
export function remember(sub,{ga,feedback}) {
  try {
    if(sub) {
      localStorage.setItem(accountKey,JSON.stringify({sub,ga,feedback}));
      return true;
    }
  } catch {}
  forget();
  return false;
}

// Use the previously granted subset only. A single top-level round trip also
// works when the browser blocks third-party cookies or unsolicited popups.
export function resume(period,metric) {
  const a=remembered();
  if(!a || !navigator.onLine)return false;
  try {
    const state=crypto.randomUUID();
    const scope=['openid'];
    if(a.ga)scope.push(analyticsScope);
    if(a.feedback)scope.push(firestoreScope);
    const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,
      response_type:'token',prompt:'none',login_hint:a.sub,scope:scope.join(' '),
      include_granted_scopes:'false',state});
    sessionStorage.setItem(pendingKey,JSON.stringify({state,time:Date.now(),period,metric}));
    location.replace(url.href);
    return true;
  } catch {return false;}
}

// Strip the fragment before loading Google scripts. Never persist credentials.
export function takeReturn() {
  const values=new URLSearchParams(location.hash.slice(1));
  const returned=values.has('access_token') || values.has('error') || values.has('state');
  if(returned)history.replaceState(null,'',location.pathname);
  let pending;
  try {
    pending=JSON.parse(sessionStorage.getItem(pendingKey));
    sessionStorage.removeItem(pendingKey);
  } catch {return {failed:true};}
  if(!returned)return pending?{failed:true}:null;
  if(!pending || !pending.state || pending.state!==values.get('state') ||
     Date.now()-pending.time>300000 || location.href!==callback ||
     values.has('error') || !remembered())return {failed:true};
  const session=sessionFrom(Object.fromEntries(values));
  if(!session || (!session.ga && !session.feedback))return {failed:true};
  return {session,period:pending.period ?? pending.days,metric:pending.metric};
}
