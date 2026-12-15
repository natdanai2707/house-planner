# crop a region of a rendered page in plan-mm coordinates with mm tick overlay
import sys
from PIL import Image, ImageDraw, ImageFont
Image.MAX_IMAGE_PIXELS=None
K=25.4/72*75  # mm per pt at 1:75
def crop(png, dpi, ox, oy, x0,y0,x1,y1, out, step=500, scale=1.0):
    im=Image.open(png).convert('RGB'); s=dpi/72
    def px(xm,ym): return ((ox+xm/K)*s,(oy+ym/K)*s)
    a=px(x0,y0); b=px(x1,y1)
    c=im.crop((int(a[0]),int(a[1]),int(b[0]),int(b[1])))
    d=ImageDraw.Draw(c,'RGBA')
    f=ImageFont.load_default()
    xm=(int(x0)//step)*step
    while xm<=x1:
        X=px(xm,0)[0]-a[0]
        d.line([(X,0),(X,c.size[1])],fill=(0,160,255,90) if xm%1000 else (0,120,255,150),width=1)
        if xm%1000==0: d.text((X+2,2),str(xm),fill=(0,0,255,255),font=f)
        xm+=step
    ym=(int(y0)//step)*step
    while ym<=y1:
        Y=px(0,ym)[1]-a[1]
        d.line([(0,Y),(c.size[0],Y)],fill=(0,160,255,90) if ym%1000 else (0,120,255,150),width=1)
        if ym%1000==0: d.text((2,Y+2),str(ym),fill=(0,0,255,255),font=f)
        ym+=step
    if scale!=1: c=c.resize((int(c.size[0]*scale),int(c.size[1]*scale)),Image.LANCZOS)
    c.save(out)
if __name__=='__main__':
    a=sys.argv; crop(a[1],int(a[2]),float(a[3]),float(a[4]),*map(float,a[5:9]),a[9],int(a[10]) if len(a)>10 else 500, float(a[11]) if len(a)>11 else 1.0)
