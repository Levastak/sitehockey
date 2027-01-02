# Разовый расчёт: «уверенный фаворит» по ценам Фонбета в сезоне 2026/27. Печатает только итоги.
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
MR=1.053
def ru2(f): k=(1/f[0]+1/f[1])/MR; return [math.floor(x*k*100+1e-6)/100 for x in f]   # та же линия с российской маржой 5,3%
# цены перед матчем и разница с Pinnacle
fa=[];un=[];mg=[];mr=[]
for g in G:
    t=iso(T(g['start'])-dt.timedelta(minutes=10)); f,p=pair(g,'f',t),pair(g,'p',t)
    if f and p:
        r=ru2(f); i=0 if p[0]<=p[1] else 1; fa.append(r[i]/p[i]-1); un.append(r[1-i]/p[1-i]-1); mg.append(1/f[0]+1/f[1]-1); mr.append(1/r[0]+1/r[1]-1); g['pc']=dv(*p); g['rc']=r
m=lambda a:sum(a)/len(a)
print('перед матчем: n',len(fa),'маржа международного %.3f, пересчитанного %.3f'%(m(mg),m(mr)),'| РФ против Pinnacle: фаворит %+.1f%%, андердог %+.1f%%'%(100*m(fa),100*m(un)))

by={(g['date'],g['A'],g['H']):g for g in G}; S=json.load(open('tools/fonbet/sure.json'))
def line(nm,z):
    if len(z)<2: print('  ',nm,len(z)); return
    print('   %-30s доход %s | зашло %.0f%% | средний кэф %.2f | к закрытию Pinnacle %s'%(nm,st([x['o']-1 if x['w'] else -1 for x in z]),100*m([x['w'] for x in z]),m([x['o'] for x in z]),st([x['o']*x['pc']-1 for x in z if x['pc']])))
def cap(g,which):
    c=[x for x in C.get(str(g['nid']),[]) if x[2] is not None]; return c[which] if c else None
def row(g,i,t,src):
    f,p=pair(g,'f',t),pair(g,'p',t)
    if not f or not p: return None
    o=ru2(f)[i] if src=='ru' else p[i]
    return dict(o=o,w=g['hw'] if i==0 else 1-g['hw'],pc=(g['pc'],1-g['pc'])[i] if 'pc' in g else None,mon=g['date'][:7],rp=ru2(f)[i]/p[i]-1)
print('\nсигналы из журнала сайта (как были, без снятых)')
for src in('ru','pin'):
    for nm,w in(('первый сбор',0),('последний сбор',-1)):
        z=[]
        for d,a,h,side,o,ol,res,p,mk in S:
            g=by.get((d,a,h))
            if res=='void' or not g: continue
            c=cap(g,w)
            if c:
                x=row(g,0 if side=='home' else 1,c[0].replace('Z','.000Z'),src)
                if x: z.append(x)
        line(('Фонбет РФ, ' if src=='ru' else 'Pinnacle, ')+nm,z)
        if src=='ru': print('      к цене Pinnacle %+.1f%%'%(100*m([x['rp'] for x in z])))
print('модель 4.6 на всех матчах сезона: не ниже 65% и на 3+ п.п. выше линии')
for which,w in(('утро',0),('вечер',-1)):
    for src in('ru','pin'):
        for P_,E_ in((.65,.03),(.62,.02),(.68,.04)):
            z=[]
            for g in G:
                c=cap(g,w)
                if not c: continue
                t=c[0].replace('Z','.000Z'); p=pair(g,'p',t)
                if not p: continue
                l=dv(*p)
                for i,(q,ll) in enumerate(((c[2],l),(1-c[2],1-l))):
                    if q>=P_ and q-ll>=E_:
                        x=row(g,i,t,src)
                        if x: z.append(x)
            line('%s %s %.2f/%.2f'%(which,src,P_,E_),z)
            if (P_,E_)==(.65,.03) and src=='ru':
                for mo in('2026-10','2026-11','2026-12'): line('   '+mo,[x for x in z if x['mon']==mo])
