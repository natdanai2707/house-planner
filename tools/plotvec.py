from vec import *
from PIL import Image, ImageDraw
import sys
K=25.4/72*75
def plot(path,pno,ox,oy,x0,y0,x1,y1,out,ppm=0.25,widths=None):
    s=segs(path,pno)
    W=int((x1-x0)*ppm);H=int((y1-y0)*ppm)
    im=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(im)
    cmap={0:(200,200,200),0.24:(0,160,0),0.36:(0,0,255),0.6:(255,0,255),1.08:(0,0,0),0.72:(255,0,0)}
    def P(x,y): return (((x-ox)*K-x0)*ppm,((y-oy)*K-y0)*ppm)
    for t in s:
        if isinstance(t[0],str): k,a,b,c,e,w,col,ty=t
        else: a,b,c,e,w,col,ty=t; k='l'
        if widths and w not in widths: continue
        colr=cmap.get(w,(255,128,0))
        if k=='re' or k=='qu': p1,p2=P(a,b),P(c,e); d.rectangle([min(p1[0],p2[0]),min(p1[1],p2[1]),max(p1[0],p2[0]),max(p1[1],p2[1])],outline=colr)
        else: d.line([P(a,b),P(c,e)],fill=colr,width=2 if w>=0.6 else 1)
    for g in range(int(x0//1000)*1000,int(x1)+1,1000):
        X=(g-x0)*ppm; d.line([(X,0),(X,H)],fill=(150,220,255)); d.text((X+2,2),str(g),fill=(0,0,255))
    for g in range(int(y0//1000)*1000,int(y1)+1,1000):
        Y=(g-y0)*ppm; d.line([(0,Y),(W,Y)],fill=(150,220,255)); d.text((2,Y+2),str(g),fill=(0,0,255))
    im.save(out)
if __name__=='__main__':
    a=sys.argv
    plot(a[1],int(a[2]),float(a[3]),float(a[4]),*map(float,a[5:9]),a[9],float(a[10]),[float(v) for v in a[11].split(',')] if len(a)>11 else None)
