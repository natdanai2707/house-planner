from lines import mm_lines
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, sys
X0,Y0,X1,Y1=-2300,-500,12600,17000; R=10
def masks(p):
    L=mm_lines(p)
    W=(X1-X0)//R; H=(Y1-Y0)//R
    m1=Image.new('L',(W,H),0); m2=Image.new('L',(W,H),0)
    d1=ImageDraw.Draw(m1); d2=ImageDraw.Draw(m2)
    for x0,y0,x1,y1,w in L:
        dx=x1-x0; dy=y1-y0; l=(dx*dx+dy*dy)**.5
        if w!=0 or l>450 or l<20: continue
        if abs(abs(dx)-abs(dy))>0.25*l: continue
        d=d1 if dx*dy>0 else d2   # '\' vs '/' in page coords (y down)
        d.line([((x0-X0)/R,(y0-Y0)/R),((x1-X0)/R,(y1-Y0)/R)],fill=255,width=1)
    return np.array(m1)>0, np.array(m2)>0
if __name__=='__main__':
    p=int(sys.argv[1]); a,b=masks(p)
    img=np.zeros(a.shape+(3,),np.uint8)+255
    img[a]=[200,0,0]; img[b]=[0,0,200]; img[a&b]=[120,0,120]
    Image.fromarray(img).save(sys.argv[2])
