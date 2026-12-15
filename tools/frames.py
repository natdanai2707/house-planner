from lines import mm_lines
import sys, json
def frames(p):
    L=[l for l in mm_lines(p) if l[4]==0.6]
    boxes=[]
    for x0,y0,x1,y1,w in L:
        b=[min(x0,x1),min(y0,y1),max(x0,x1),max(y0,y1)]
        boxes.append(b)
    # merge boxes that touch (within 15mm)
    ch=True
    while ch:
        ch=False
        for i in range(len(boxes)):
            for j in range(i+1,len(boxes)):
                a,b=boxes[i],boxes[j]
                if a[0]<=b[2]+15 and a[2]>=b[0]-15 and a[1]<=b[3]+15 and a[3]>=b[1]-15:
                    boxes[i]=[min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3])]; boxes.pop(j); ch=True; break
            if ch: break
    return [[round(v) for v in b] for b in sorted(boxes,key=lambda b:(b[1],b[0])) if -3000<b[0]<13000 and -1000<b[1]<17000]
if __name__=='__main__':
    for b in frames(int(sys.argv[1])): print(b, 'L=%d'%max(b[2]-b[0],b[3]-b[1]))
