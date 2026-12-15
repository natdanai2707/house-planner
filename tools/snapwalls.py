import json,sys
from lines import mm_lines
S='/tmp/claude-0/s/619539926047/scratchpad/'
def snap(pno):
    L=[l for l in mm_lines(pno) if l[4]>0]
    R=json.load(open(S+f'wr{pno}.json')); out=[]
    for r in R:
        x0,y0,x1,y1=r['x0'],r['y0'],r['x1'],r['y1']
        vert=(y1-y0)>(x1-x0)
        if vert:
            a,b=y0+20,y1-20
            cand=[ (x0p) for (x0p,ya,x1p,yb,w) in L if abs(x0p-x1p)<2 and min(ya,yb)<b and max(ya,yb)>a]
            left=[c for c in cand if x0-90<=c<=x0+5]; right=[c for c in cand if x1-5<=c<=x1+90]
            nx0=max(left) if left else None; nx1=min(right) if right else None
            out.append(dict(x0=round(nx0) if nx0 is not None else x0-20,y0=y0-10,x1=round(nx1) if nx1 is not None else x1+20,y1=y1+10,cross=r['cross'],ok=bool(left and right),o='v'))
        else:
            a,b=x0+20,x1-20
            cand=[ (ya) for (xa,ya,xb,yb,w) in L if abs(ya-yb)<2 and min(xa,xb)<b and max(xa,xb)>a]
            top=[c for c in cand if y0-90<=c<=y0+5]; bot=[c for c in cand if y1-5<=c<=y1+90]
            ny0=max(top) if top else None; ny1=min(bot) if bot else None
            out.append(dict(x0=x0-10,y0=round(ny0) if ny0 is not None else y0-20,x1=x1+10,y1=round(ny1) if ny1 is not None else y1+20,cross=r['cross'],ok=bool(top and bot),o='h'))
    return out
for p in (0,1):
    o=snap(p); json.dump(o,open(S+f'ws{p}.json','w'))
    print('FL',p+1)
    for i,w in enumerate(o): print(i,w['o'],w['x0'],w['y0'],w['x1'],w['y1'],'t=',(w['x1']-w['x0']) if w['o']=='v' else (w['y1']-w['y0']),w['cross'],'' if w['ok'] else 'NOSNAP')
