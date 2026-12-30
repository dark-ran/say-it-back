# 사용: python3 eval/score.py 예측.json [eval/notices.json]  — 정확도·혼동표, 글자쌍 겹침 기준선(코드만, 정답을 보고 문턱을 고른 가장 유리한 값)과 비교
import json,sys,re,collections
R=json.load(open(sys.argv[1]))
def rep(name,pairs):
    c=collections.Counter(pairs); acc=sum(v for (g,p),v in c.items() if g==p)/len(pairs)
    print(f'{name}: 정확도 {acc:.1%} ({len(pairs)}개)')
    for g in ['ok','wrong','missing']:
        row={p:c[(g,p)] for p in ['ok','wrong','missing']}; tot=sum(c[(g,p)] for p in set(p for _,p in c))
        print(f'  정답 {g:7s} {tot:3d} → 예측 {row}')
rep('AI',[(r['gold'],r['pred']) for r in R])
if len(sys.argv)>2:
    N={n['id']:n for n in json.load(open(sys.argv[2]))}
    bg=lambda s:set(re.sub(r'\s','',s)[i:i+2] for i in range(len(re.sub(r'\s','',s))-1))
    def base(item,said):  # 낱말(글자 두 개) 겹침 기준선: 항목 글자쌍이 말에 얼마나 들어 있나
        a=bg(item); sc=len(a&bg(said))/max(1,len(a)); return sc
    sc=[(r['gold'],base(N[r['id']]['items'][r['ii']],N[r['id']]['retells'][r['ri']]['text'])) for r in R]
    best=max(((t1,t2) for t1 in [x/100 for x in range(5,80,5)] for t2 in [x/100 for x in range(5,95,5)] if t2>t1),
             key=lambda t:sum(g==('ok' if s>=t[1] else 'wrong' if s>=t[0] else 'missing') for g,s in sc))
    rep(f'겹침 기준선(문턱 {best}, 정답 보고 최적화)',[(g,'ok' if s>=best[1] else 'wrong' if s>=best[0] else 'missing') for g,s in sc])
