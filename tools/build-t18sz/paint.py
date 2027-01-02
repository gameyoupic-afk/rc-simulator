"""Step 3b: silver case, black gimbal rings and the printed names, redrawn on the baked front and back."""
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
S=2;W,H=912*S,1310*S
im=Image.open('front_color.png').convert('RGB');dr=ImageDraw.Draw(im)
B='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';L='/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf'
def erase(x0,y0,x1,y1):
    a=np.asarray(im).copy();b=[int(v*S) for v in(x0,y0,x1,y1)];r=a[b[1]:b[3],b[0]:b[2]].astype(float)
    # blend between the clean columns on both sides
    l=np.median(a[b[1]:b[3],b[0]-6:b[0]].reshape(-1,3),0);q=np.median(a[b[1]:b[3],b[2]:b[2]+6].reshape(-1,3),0);t=np.linspace(0,1,r.shape[1])[None,:,None]
    a[b[1]:b[3],b[0]:b[2]]=l*(1-t)+q*t;im.paste(Image.fromarray(a))
def text(s,x,y,h,col=(28,30,36),wide=1.45,font=B,italic=0):
    f=ImageFont.truetype(font,160);b=f.getbbox(s);m=Image.new('L',(b[2]-b[0]+20,b[3]-b[1]+20));ImageDraw.Draw(m).text((10-b[0],10-b[1]),s,255,font=f)
    k=h*S/(b[3]-b[1]);m=m.resize((max(1,int(m.width*k*wide)),max(1,int(m.height*k))),Image.LANCZOS)
    im.paste(Image.new('RGB',m.size,col),(int(x*S-m.width/2),int(y*S-m.height/2)),m)
for box in[(64,514,93,530),(222,472,253,489),(658,472,688,489),(817,515,847,531),(322,450,353,467),(551,450,581,467),(341,624,371,639),(538,624,565,638),
  (330,905,358,920),(551,905,579,920),(244,910,272,926),(637,910,662,925),(58,920,146,935),(764,919,852,934),(62,1060,172,1102),(740,1058,840,1102)]:erase(*box)
for s,x,y in[('SA',78,522),('SB',237,481),('SC',673,481),('SD',832,523),('LD',338,459),('RD',566,459),('T6',356,632),('T5',552,631),('T3',344,913),('T2',565,913),('T4',258,918),('T1',650,918)]:text(s,x,y,8.5)
text('HOME/EXIT',102,928,7,(70,74,84));text('U.MENU/MON',808,927,7,(70,74,84),1.25)
w=(226,229,236)
text('FASST',108,1083,17,w,1.0,L);text('est',158,1086,11,w,1.0,L);dr=ImageDraw.Draw(im)
dr.arc([68*S,1063*S,166*S,1101*S],150,330,fill=w,width=4)
text('18',762,1069,13,w,1.5);text('CH',799,1072,7,w,1.5);dr.rectangle([742*S,1079*S,838*S,1080*S],fill=w)
text('Computer',783,1087,7,w,1.45);text('System',774,1097,8,w,1.45)
a=np.asarray(im).astype(float)
yy,xx=np.mgrid[0:H,0:W]/S;X=(xx/912)*.76-.38;Y=1.0876-yy/1310*1.0916
lum=a.mean(2);light=np.clip((lum-120)/60,0,1)
# silver paint instead of white plastic, as on the real case
silver=np.array([176,183,196.])/np.array([206,205,216.])
dark=np.zeros_like(lum)
for c in(-.2185,.2165):
    dark=np.maximum(dark,np.clip((.1085-np.hypot(X-c,Y-.47))/.0015,0,1))     # black gimbal rings
dark=np.maximum(dark,(np.clip((.052-Y)/.0015,0,1))*(abs(X)<.26)*(Y<.05)*np.clip((.034+np.clip((.235-abs(X))*.2,-.1,0)-Y)/.001,0,1))  # dark foot
near=np.zeros_like(lum)+(lum>90)
tint=a*silver
blk=np.array([30,31,36.])
# white marks inside the wells stay white
wells=np.zeros_like(dark,bool)
for c in(-.2185,.2165):wells|=np.hypot(X-c,Y-.47)<.094
k=(dark*near*~wells)[...,None]
out=np.where(wells[...,None],a*1.0,tint*(1-k)+blk*k)
# LCD frame is gunmetal
fr=((abs(X)<.229)&(Y>.045)&(Y<.305)&(lum>110)&(abs(X)>.190));fr=Image.fromarray((fr*255).astype('u1')).filter(ImageFilter.GaussianBlur(1.5))
fr=(np.asarray(fr)/255)[...,None];out=out*(1-fr)+np.array([92,97,108.])*fr
# blacks of the source are crushed; lift them to plastic
out=np.maximum(out,np.array([17,18,21.])*(1))
out=Image.fromarray(np.clip(out,0,255).astype('u1'));out.save('front_paint.png')
bk=np.asarray(Image.open('back_color.png').convert('RGB')).astype(float)
im=Image.fromarray(bk.astype('u1'));erase(326,845,592,905);erase(64,508,94,566);erase(818,508,850,566);text('Futaba',456,868,38,(40,42,50),1.25);bk=np.asarray(im)*silver;bk=np.maximum(bk,18)
Image.fromarray(bk.astype('u1')).save('back_paint.png')
