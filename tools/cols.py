from vec import *
import sys
K=25.4/72*75
def cols(path,pno,ox,oy):
    s=segs(path,pno)
    pts=[]
    for x in s:
        if x[-2]==(1.0,0.0,0.0):
            if isinstance(x[0],str): pts.append((x[1],x[2],x[3],x[4]))
            else: pts.append(x[:4])
    # cluster boxes
    boxes=[]
    for a in pts:
        b=[min(a[0],a[2]),min(a[1],a[3]),max(a[0],a[2]),max(a[1],a[3])]
        merged=False
        for bb in boxes:
            if b[0]<=bb[2]+0.5 and b[2]>=bb[0]-0.5 and b[1]<=bb[3]+0.5 and b[3]>=bb[1]-0.5:
                bb[0]=min(bb[0],b[0]);bb[1]=min(bb[1],b[1]);bb[2]=max(bb[2],b[2]);bb[3]=max(bb[3],b[3]);merged=True;break
        if not merged: boxes.append(b)
    # second pass merge
    ch=True
    while ch:
        ch=False
        for i in range(len(boxes)):
            for j in range(i+1,len(boxes)):
                a,b=boxes[i],boxes[j]
                if a[0]<=b[2]+0.5 and a[2]>=b[0]-0.5 and a[1]<=b[3]+0.5 and a[3]>=b[1]-0.5:
                    boxes[i]=[min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3])]; boxes.pop(j); ch=True; break
            if ch: break
    out=[]
    for b in boxes:
        x0=(b[0]-ox)*K;y0=(b[1]-oy)*K;x1=(b[2]-ox)*K;y1=(b[3]-oy)*K
        out.append((round((x0+x1)/2),round((y0+y1)/2),round(x1-x0),round(y1-y0)))
    return sorted(out,key=lambda t:(t[1],t[0]))
if __name__=='__main__':
    for c in cols(sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4])): print(c)
