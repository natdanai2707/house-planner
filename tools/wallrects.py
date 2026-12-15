import numpy as np, sys, json
from scipy import ndimage as nd
from wallmask import masks, X0, Y0, R
def rects(p, clip=None):
    a,b=masks(p)
    out=[]
    for name,m in (('any',a|b),):
        c=nd.binary_closing(m,structure=np.ones((7,7)))
        o=nd.binary_opening(c,structure=np.ones((6,6)))
        cross=nd.binary_opening(nd.binary_closing(a,np.ones((7,7))),np.ones((5,5))) & nd.binary_opening(nd.binary_closing(b,np.ones((7,7))),np.ones((5,5)))
        lab,n=nd.label(o)
        work=o.copy()
        # greedy rectangle decomposition
        while work.any():
            ys,xs=np.nonzero(work)
            # pick top-left pixel
            i=np.lexsort((xs,ys))[0]; y,x=ys[i],xs[i]
            # extend right
            x2=x
            while x2+1<work.shape[1] and work[y,x2+1]: x2+=1
            y2=y
            while y2+1<work.shape[0] and work[y2+1,x:x2+1].all(): y2+=1
            # try vertical-first alternative
            yb=y
            while yb+1<work.shape[0] and work[yb+1,x]: yb+=1
            xb=x
            while xb+1<work.shape[1] and work[y:yb+1,xb+1].all(): xb+=1
            if (yb-y+1)*(xb-x+1)>(y2-y+1)*(x2-x+1): y2,x2=yb,xb
            work[y:y2+1,x:x2+1]=False
            w=(x2-x+1)*R; h=(y2-y+1)*R
            if min(w,h)<60 or max(w,h)<150: continue
            frac=cross[y:y2+1,x:x2+1].mean()
            out.append(dict(x0=int(X0+x*R),y0=int(Y0+y*R),x1=int(X0+(x2+1)*R),y1=int(Y0+(y2+1)*R),cross=round(float(frac),2)))
    return out
if __name__=='__main__':
    r=rects(int(sys.argv[1]))
    for t in r: print(t)
    json.dump(r,open(sys.argv[2],'w'))
