import json,sys
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
S='/tmp/claude-0/s/619539926047/scratchpad/'
for p in (0,1):
    r=json.load(open(S+'wr%d.json'%p))
    im=Image.open(S+'pg/fp300-%d.png'%(p+1)).convert('RGB'); s=300/72; K=25.4/72*75
    d=ImageDraw.Draw(im,'RGBA')
    P=lambda x,y:((244.62+x/K)*s,(94.43+y/K)*s)
    for i,t in enumerate(r):
        a=P(t['x0'],t['y0']); b=P(t['x1'],t['y1'])
        d.rectangle([a,b],fill=(0,200,0,90) if t['cross']<0.3 else (255,0,255,90),outline=(0,120,0,255))
        d.text((a[0]+2,a[1]+2),str(i),fill=(0,0,0,255))
    im.crop((int(140*s),int(60*s),int(740*s),int(720*s))).resize((1250,1375)).save(S+'wrv%d.png'%p)
