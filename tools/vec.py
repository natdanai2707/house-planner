import pymupdf as fitz, collections, sys, json
def segs(path, pno):
    d=fitz.open(path); p=d[pno]
    out=[]
    for x in p.get_drawings():
        w=round(x.get('width') or 0,2); col=tuple(round(v,2) for v in (x.get('color') or ()))
        for it in x['items']:
            if it[0]=='l':
                a,b=it[1],it[2]; out.append((a.x,a.y,b.x,b.y,w,col,x['type']))
            elif it[0]=='re':
                r=it[1]; out.append(('re',r.x0,r.y0,r.x1,r.y1,w,col,x['type']))
            elif it[0]=='c':
                a,b=it[1],it[4]; out.append(('c',a.x,a.y,b.x,b.y,w,col,x['type']))
            elif it[0]=='qu':
                q=it[1]; out.append(('qu',q.ul.x,q.ul.y,q.lr.x,q.lr.y,w,col,x['type']))
    return out
