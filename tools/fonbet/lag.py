# Разовый расчёт: запаздывает ли Фонбет за Pinnacle до начала матча. Печатает только итоги.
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

def secs(a,b): return (T(b)-T(a)).total_seconds()
def steps(g,k,price):
    """Отрезки (с, по, цены): все моменты, когда что-то менялось у любой из контор за 72 часа до начала."""
    t0=iso(T(g['start'])-dt.timedelta(hours=72)); e=g['start']
    ts=sorted({x[0] for c in('fh','fa','ph','pa') for x in g[c] if t0<=x[0]<e}|{t0}); out=[]
    for a,b in zip(ts,ts[1:]+[e]):
        f,p=pair(g,'f',a),pair(g,'p',a)
        if f and p: out.append((a,b,(ru2(f) if price=='ru' else list(f)),p))
    return out
def fair(p,how):
    if how=='mult': return dv(*p)
    a,b=1/p[0],1/p[1]; d=(a+b-1)/2; return a-d            # маржа поровну: строже к андердогам
def windows(th,price='ru',how='mult',hold=60,model=None,months=None,lo=0):
    """Первое окно на сторону матча, где кэф × честный шанс ≥ 1+th и держится не меньше hold секунд. Ставка через hold секунд."""
    R=[]
    for g in G:
        if 'pc' not in g or (months and g['date'][:7] not in months): continue
        S=steps(g,0,price); c=[x for x in C.get(str(g['nid']),[]) if x[2] is not None]
        for i in(0,1):
            j=0
            while j<len(S):
                def ok(z):
                    q=fair(z[3],how)
                    if model:
                        cc=[x for x in c if x[0].replace('Z','.000Z')<=z[0]]
                        if not cc: return None
                        q=sg(.5*lg(cc[-1][2])+.5*lg(q))
                    q=q if i==0 else 1-q; return q*z[2][i]>=1+th
                if ok(S[j]):
                    k=j
                    while k+1<len(S) and S[k+1][0]==S[k][1] and ok(S[k+1]): k+=1
                    d=secs(S[j][0],S[k][1])
                    if d>=hold:
                        at_=next(z for z in S[j:k+1] if secs(S[j][0],z[1])>=hold)
                        w=g['hw'] if i==0 else 1-g['hw']; o=at_[2][i]
                        R.append(dict(o=o,w=w,pc=(g['pc'],1-g['pc'])[i],d=d,h=secs(S[j][0],g['start'])/3600,mon=g['date'][:7],pin=at_[3][i],fav=(g['pc'],1-g['pc'])[i]>=.5)); break
                    j=k+1
                else: j+=1
    return R
def show(nm,R):
    if not R: print('  ',nm,'нет'); return
    d=sorted(x['d'] for x in R); h=sorted(x['h'] for x in R)
    print('   %-34s %4d | доход %s | к закрытию %s | окно медиана %.0f мин | за %.1f ч до матча | фавориты %d%%'%(nm,len(R),st(roi(R)),st(clv(R)),d[len(d)//2]/60,h[len(h)//2],100*sum(x['fav'] for x in R)/len(R)))
roi=lambda L:[x['o']-1 if x['w'] else -1 for x in L]
clv=lambda L:[x['o']*x['pc']-1 for x in L]
n=sum(1 for g in G if 'pc' in g); print('\nматчей',n)
for price in('ru','raw'):
    print('ЦЕНА',price)
    for how in('mult','add'):
        for th in(0,.01,.02,.03):
            show('%s запас %+.0f%% держится 1 мин'%(how,100*th),windows(th,price,how))
    for hold in(5*60,15*60,60*60): show('запас +1%% держится %d мин'%(hold//60),windows(.01,price,'mult',hold))
    for mo in('2026-10','2026-11','2026-12'): show(mo+' запас +1%, 1 мин',windows(.01,price,'mult',60,months=[mo]))
print('МОДЕЛЬ + первая подходящая цена, РФ')
for th in(.02,.04): show('модель 50/50 порог %+.0f%%'%(100*th),windows(th,'ru','mult',60,model=True))
# кто ходит первым
lead=[];lag=[];move=[]
for g in G:
    S=steps(g,0,'ru')
    for h in(12,6,2):
        t=iso(T(g['start'])-dt.timedelta(hours=h)); t1=iso(T(g['start'])-dt.timedelta(hours=h-1)); f0,p0,f1,p1=pair(g,'f',t),pair(g,'p',t),pair(g,'f',t1),pair(g,'p',t1)
        if f0 and p0 and f1 and p1: move.append((lg(dv(*p0))-lg(dv(*f0)),lg(dv(*f1))-lg(dv(*f0)),lg(dv(*p1))-lg(dv(*p0))))
b=lambda X,Y:sum(x*y for x,y in zip(X,Y))/sum(x*x for x in X); X=[z[0] for z in move]; print('расхождение закрывает за час: Фонбет к Pinnacle %.0f%%, Pinnacle к Фонбету %.0f%%, n %d, средний разрыв %.3f'%(100*b(X,[z[1] for z in move]),-100*b(X,[z[2] for z in move]),len(X),sum(map(abs,X))/len(X)))
D=[]
for g in G:
    for a,b_,r,p in steps(g,0,'ru'): D.append((secs(a,b_),max(r[0]*dv(*p),r[1]*(1-dv(*p)))-1))
tot=sum(x[0] for x in D); print('доля времени с запасом: >0%% %.1f%%, >1%% %.1f%%, >2%% %.2f%%'%tuple(100*sum(x[0] for x in D if x[1]>t)/tot for t in(0,.01,.02)))
