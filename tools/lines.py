from vec import *
import sys, collections
K=25.4/72*75; OX=244.62; OY=94.43
def mm_lines(pno, path='../input/plans/Floor_Plan_FL1-2.pdf'):
    out=[]
    for t in segs(path,pno):
        if isinstance(t[0],str): continue
        x0,y0,x1,y1,w,c,ty=t
        out.append(((x0-OX)*K,(y0-OY)*K,(x1-OX)*K,(y1-OY)*K,w))
    return out
def vlines(L, xr, yr, minlen=300):
    res=collections.defaultdict(float)
    for x0,y0,x1,y1,w in L:
        if abs(x0-x1)<3 and xr[0]<=x0<=xr[1]:
            a,b=sorted((y0,y1))
            a=max(a,yr[0]); b=min(b,yr[1])
            if b-a>0: res[(round(x0),w)]+=b-a
    return sorted([(k,round(v)) for k,v in res.items() if v>=minlen])
def hlines(L, yr, xr, minlen=300):
    res=collections.defaultdict(float)
    for x0,y0,x1,y1,w in L:
        if abs(y0-y1)<3 and yr[0]<=y0<=yr[1]:
            a,b=sorted((x0,x1)); a=max(a,xr[0]); b=min(b,xr[1])
            if b-a>0: res[(round(y0),w)]+=b-a
    return sorted([(k,round(v)) for k,v in res.items() if v>=minlen])
if __name__=='__main__':
    p=int(sys.argv[1]); L=mm_lines(p)
    mode=sys.argv[2]; a,b,c,d=map(float,sys.argv[3:7])
    m=int(sys.argv[7]) if len(sys.argv)>7 else 300
    for r in (vlines(L,(a,b),(c,d),m) if mode=='v' else hlines(L,(a,b),(c,d),m)): print(r)
