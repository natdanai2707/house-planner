"""Sample median colours from render patches (full-res px, 1840x1230).
Writes data/render-color-samples.json and docs/img/color-samples.png (patch crops for checking)."""
import json, statistics as st
from PIL import Image, ImageDraw, ImageFont
R='input/renders/'
P=[  # key, file, box (x0,y0,x1,y1), note
 ('cabinet_white_cream','04-fl1-kitchen-01-cooking.jpg',(470,330,510,400),'บานตู้บนครัว'),
 ('wood_oak_laminate','04-fl1-kitchen-01-cooking.jpg',(600,900,660,980),'บานตู้ล่างครัว'),
 ('kitchen_top_quartz','05-fl1-kitchen-02-laundry-sink.jpg',(1120,805,1260,825),'ท็อปครัวฝั่งซิงก์'),
 ('floor_tile_fl1','04-fl1-kitchen-01-cooking.jpg',(560,1120,640,1180),'พื้นครัว'),
 ('ceiling_white','04-fl1-kitchen-01-cooking.jpg',(760,60,840,100),'ฝ้าครัว'),
 ('wall_paint_beige_grey','08-fl1-bedroom-02.jpg',(960,460,1040,540),'ผนังห้องนอน 1'),
 ('ceiling_white_b','08-fl1-bedroom-02.jpg',(860,60,940,100),'ฝ้าห้องนอน 1'),
 ('bath_wall_tile_grey','03-fl1-bathroom-01.jpg',(980,200,1060,290),'กระเบื้องผนังห้องน้ำ'),
 ('bath_floor_tile_dark','03-fl1-bathroom-01.jpg',(680,1120,760,1170),'กระเบื้องพื้นห้องน้ำ'),
 ('bath_top_black_stone','03-fl1-bathroom-01.jpg',(780,810,860,830),'ท็อปหินดำ'),
 ('bath_vanity_wood','03-fl1-bathroom-01.jpg',(500,950,600,1010),'ตู้ลอยไม้'),
 ('altar_wood','09-fl1-foyer-altar.jpg',(680,560,712,660),'ผนังหิ้งพระไม้'),
 ('frame_bronze','09-fl1-foyer-altar.jpg',(1233,520,1241,700),'กรอบกระจกบรอนซ์'),
 ('floor_tile_fl1_b','09-fl1-foyer-altar.jpg',(880,1120,960,1180),'พื้นโถง'),
 ('floor_wood_vinyl_fl2','11-fl2-sitting-tv.jpg',(1180,860,1280,940),'พื้นไม้ชั้น 2'),
 ('tv_wall_white','11-fl2-sitting-tv.jpg',(500,560,560,660),'ผนังทีวีขาว'),
 ('curtain_sheer','11-fl2-sitting-tv.jpg',(310,480,345,560),'ม่านโปร่ง'),
 ('fluted_glass_tinted','15-fl2-walkin-closet-02.jpg',(260,560,310,660),'กระจกลอนสีชา'),
 ('mezz_wood_floor','10-mezzanine-study.jpg',(900,1120,1000,1180),'พื้นชั้นลอย'),
 ('ext_wall_beige','@docs/img/exterior-cover-a01.jpg',(720,730,800,790),'ผนังภายนอกชั้น 1 (ภาพปก A-01)'),
 ('ext_planter_white','@docs/img/exterior-cover-a01.jpg',(1345,640,1410,680),'กระบะต้นไม้ชั้น 2 (ภาพปก)'),
 ('ext_soffit_beige','@docs/img/exterior-cover-a01.jpg',(1100,357,1250,372),'ฝ้าชายคา/แผงหลังคา (ภาพปก)'),
 ('ext_fence_bronze','@docs/img/exterior-cover-a01.jpg',(660,830,740,870),'รั้วเหล็กสีบรอนซ์ (ภาพปก)'),
]
out={}; crops=[]
for k,f,b,n in P:
    im=Image.open(f[1:] if f.startswith('@') else R+f).convert('RGB'); c=im.crop(b); px=list(c.get_flattened_data())
    med=tuple(int(st.median([p[i] for p in px])) for i in range(3))
    out[k]={'hex':'#%02X%02X%02X'%med,'source':f,'box':b,'note':n}
    crops.append((k,c.resize((120,120)),med))
json.dump(out,open('data/render-color-samples.json','w'),ensure_ascii=False,indent=1)
W=4; H=(len(crops)+W-1)//W
S=Image.new('RGB',(W*260,H*140),'white'); d=ImageDraw.Draw(S)
for i,(k,c,m) in enumerate(crops):
    x=(i%W)*260; y=(i//W)*140; S.paste(c,(x+5,y+5)); d.rectangle([x+130,y+5,x+250,y+60],fill=m)
    d.text((x+130,y+65),k[:22],fill='black'); d.text((x+130,y+80),'#%02X%02X%02X'%m,fill='black')
S.save('docs/img/color-samples.png')
for k,v in out.items(): print(k,v['hex'])
