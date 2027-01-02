# Разовый расчёт: правило по ценам Фонбета в сезоне 2026/27. Печатает только итоги.
import json,math,sys,bisect,datetime as dt,collections,os
sys.path.insert(0,'scripts'); import fetch
R=json.load(open(sys.argv[1]))
lg=lambda p:math.log(p/(1-p)); sg=lambda z:1/(1+math.exp(-z)); dv=lambda a,b:(1/a)/(1/a+1/b)
T=lambda s:dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def st(a):
    if len(a)<2: return '%d'%len(a)
    m=sum(a)/len(a); return '%4d %+6.1f ± %.1f'%(len(a),100*m,100*(sum((x-m)**2 for x in a)/(len(a)-1))**.5/len(a)**.5)
def at(r,t):   # цена, действовавшая в момент t
    i=bisect.bisect_right([x[0] for x in r],t)-1
    return r[i][1] if i>=0 and r[i][2] else None
def pair(g,k,t): 
    a,b=at(g[k+'h'],t),at(g[k+'a'],t); return (a,b) if a and b and 0<1/a+1/b-1<.15 else None
iso=lambda d:d.strftime('%Y-%m-%dT%H:%M:%S.000Z')
A={}
for g in json.load(open('site/archive.json'))['games']:
    if g.get('as') is not None: A.setdefault((g['away'],g['home']),[]).append(g)
G=[]
for g in R:
    a,h=fetch.team_abbr(g['away']),fetch.team_abbr(g['home']); s=T(g['start']); d=(s-dt.timedelta(hours=5)).date().isoformat()
    m=[x for x in A.get((a,h),[]) if abs((dt.date.fromisoformat(x['date'])-dt.date.fromisoformat(d)).days)<=1]
    if m: g.update(nid=m[0]['id'],hw=int(m[0]['hs']>m[0]['as']),date=m[0]['date'],A=a,H=h); G.append(g)
C=json.load(open('tools/fonbet/model.json')); RU=1.026
print('матчей в архиве',len(R),'сопоставлено',len(G),'с Фонбетом',sum(1 for g in G if g['fh']),'с Pinnacle',sum(1 for g in G if g['ph']))
def ru(x): return math.floor(x*RU*100+1e-6)/100
# цены перед матчем и разница с Pinnacle
fa=[];un=[];mg=[];mr=[]
for g in G:
    t=iso(T(g['start'])-dt.timedelta(minutes=10)); f,p=pair(g,'f',t),pair(g,'p',t)
    if f and p:
        r=[ru(f[0]),ru(f[1])]; i=0 if p[0]<=p[1] else 1; fa.append(r[i]/p[i]-1); un.append(r[1-i]/p[1-i]-1); mg.append(1/f[0]+1/f[1]-1); mr.append(1/r[0]+1/r[1]-1); g['pc']=dv(*p); g['rc']=r
m=lambda a:sum(a)/len(a)
print('перед матчем: n',len(fa),'маржа международного %.3f, пересчитанного %.3f'%(m(mg),m(mr)),'| РФ против Pinnacle: фаворит %+.1f%%, андердог %+.1f%%'%(100*m(fa),100*m(un)))
def sig(which,th=.02,shift=0,price='ru',early=None,share=.5):
    out=[]
    for g in G:
        c=C.get(str(g['nid']))
        if not c: continue
        cc=[x for x in c if x[2] is not None]
        if which=='am': cc=cc[:1]
        else: cc=cc[-1:]
        if not cc: continue
        t=cc[0][0].replace('Z','.000Z'); f,p=pair(g,'f',t),pair(g,'p',t)
        if not f or not p: continue
        pl=dv(*p); q=sg(share*lg(cc[0][2])+(1-share)*lg(pl)); r=[ru(f[0]),ru(f[1])] if price=='ru' else list(p)
        i=max((0,1),key=lambda i:(q,1-q)[i]*r[i]); Q=(q,1-q)[i]
        o=dict(g=g,i=i,o=r[i],fav=(pl,1-pl)[i]>=.5,w=g['hw'] if i==0 else 1-g['hw'],sig=Q*r[i]>=1+th,pc=(g['pc'],1-g['pc'])[i] if 'pc' in g else None,mon=g['date'][:7],q=Q,hrs=(T(g['start'])-T(t)).total_seconds()/3600)
        out.append(o)
    return out
roi=lambda L:[x['o']-1 if x['w'] else -1 for x in L]
clv=lambda L:[x['o']*x['pc']-1 for x in L if x['pc']]
for which in('am','pm'):
    for price in('ru','pin'):
        L=sig(which,price=price); S=[x for x in L if x['sig']]
        print('\n',which,'цена',price,'проверено',len(L),'часов до матча медиана %.1f'%sorted(x['hrs'] for x in L)[len(L)//2])
        for nm,z in(('все',S),('фавориты',[x for x in S if x['fav']]),('андердоги',[x for x in S if not x['fav']])): print('   %-10s доход %s | к закрытию Pinnacle %s | зашло %d'%(nm,st(roi(z)),st(clv(z)),sum(x['w'] for x in z)))
L=sig('pm')
print('\nпороги, вечер, РФ')
for th in(0,.01,.02,.03,.04,.06):
    S=[x for x in sig('pm',th) if x['sig']]; F=[x for x in S if x['fav']]; print('  %+.0f%%'%(100*th),'все',st(roi(S)),'| фав',st(roi(F)))
print('по месяцам, вечер, РФ, порог 2%')
for mo in('2026-10','2026-11','2026-12'):
    S=[x for x in L if x['sig'] and x['mon']==mo]; F=[x for x in S if x['fav']]; print('  ',mo,'все',st(roi(S)),'| фав',st(roi(F)))
B=[]
for g in G:
    if 'rc' in g: i=0 if g['pc']>=.5 else 1; B.append(g['rc'][i]-1 if (g['hw'] if i==0 else 1-g['hw']) else -1)
print('вслепую на фаворита по РФ-цене',st(B))
