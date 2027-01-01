"""Слои живого фона (js/sky.js) из исходной картины.

    git show origin/main:art/tide.webp > /tmp/tide.webp
    pip install numpy pillow opencv-python-headless ncnn
    python3 tools/sky-layers.py /tmp/tide.webp art <папка models>

Картину и корабль увеличивает вдвое нейросеть Real-ESRGAN (минут пять на процессоре), иначе на телефоне они мыльные:
у исходной 887 точек в высоту, у экрана — 2500. Папка models — из архива realesrgan-ncnn-vulkan-20220424-ubuntu.zip
со страницы https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0

Пишет в папку art: tide.webp — картину без маленьких кораблей, tide-mask.webp — что чем движется, fighter.webp —
вырезанный корабль. Маска — две картинки одна под другой, R G B: сверху море, пламя, большой корабль; снизу облака,
сияние, звёзды.
"""
import os, sys
import cv2, ncnn, numpy as np
from PIL import Image
SRC, OUT, MODELS = sys.argv[1:4]
net = ncnn.Net()
net.load_param(os.path.join(MODELS, 'realesrgan-x4plus.param')); net.load_model(os.path.join(MODELS, 'realesrgan-x4plus.bin'))
def twice(im, T=192, P=12):
    """RGB-картинка вдвое больше: сеть увеличивает вчетверо, плитками с запасом P по краям, и результат сжимается."""
    h, w = im.shape[:2]; src = np.pad(im, ((P,P),(P,P),(0,0)), 'reflect').astype(np.float32)/255; out = np.zeros((h*4, w*4, 3), np.uint8)
    for y in range(0, h, T):
        for x in range(0, w, T):
            b, a = min(T, h-y), min(T, w-x); ex = net.create_extractor()
            tile = src[y:y+b+2*P, x:x+a+2*P].transpose(2,0,1).copy() # ncnn.Mat не копирует: плитка должна дожить до конца
            ex.input('data', ncnn.Mat(tile)); o = np.array(ex.extract('output')[1])[:, P*4:(P+b)*4, P*4:(P+a)*4]
            out[y*4:(y+b)*4, x*4:(x+a)*4] = (np.clip(o, 0, 1)*255 + .5).astype(np.uint8).transpose(1,2,0)
    # Уменьшенная обратно, она должна совпасть с исходной: испорченную плитку иначе видно только глазами
    off = np.abs(blur(cv2.resize(out, (w, h), interpolation=cv2.INTER_AREA), 4) - blur(im, 4)).max()
    assert off < 25, f'картина после увеличения не похожа на исходную: {off}'
    return cv2.resize(out, (w*2, h*2), interpolation=cv2.INTER_AREA)
pic=np.array(Image.open(SRC).convert('RGB')); H,W=pic.shape[:2]
f=pic.astype(np.float32)/255; r,g,b=f[...,0],f[...,1],f[...,2]
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
def poly(*p):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(p,np.int32)],255); return m
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def blur(m,s): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
# --- большой корабль: контур от руки, край уточняет GrabCut
ship=poly((1197,165),(1300,172),(1345,180),(1420,190),(1455,185),(1460,130),(1466,180),(1495,160),(1510,150),(1518,138),(1525,150),(1555,148),(1560,130),(1535,130),(1575,108),(1572,85),(1580,90),(1590,75),(1605,60),(1612,30),(1638,0),(1645,40),(1650,70),(1665,95),(1655,100),(1690,130),(1660,140),(1665,150),(1700,145),(1720,60),(1727,40),(1740,110),(1745,135),(1774,128),(1774,180),(1745,188),(1725,225),(1715,200),(1700,200),(1690,225),(1680,240),(1730,275),(1700,280),(1640,260),(1590,265),(1588,300),(1582,330),(1560,345),(1550,402),(1545,350),(1480,345),(1465,420),(1455,400),(1445,455),(1438,400),(1420,440),(1418,390),(1405,395),(1365,385),(1350,350),(1340,400),(1330,425),(1335,360),(1322,360),(1290,430),(1290,360),(1200,380),(1290,340),(1365,300),(1350,310),(1300,245),(1240,200))
gc=np.full((H,W),cv2.GC_BGD,np.uint8); k=np.ones((3,3),np.uint8)
gc[cv2.dilate(ship,k,iterations=7)>0]=cv2.GC_PR_BGD; gc[ship>0]=cv2.GC_PR_FGD; gc[cv2.erode(ship,k,iterations=7)>0]=cv2.GC_FGD
x0,y0=1150,0
sub=gc[y0:480,x0:].copy(); cv2.grabCut(cv2.cvtColor(pic[y0:480,x0:],cv2.COLOR_RGB2BGR),sub,None,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_MASK)
s2=np.zeros((H,W),np.uint8); s2[y0:480,x0:]=np.where((sub==1)|(sub==3),255,0); s2=cv2.morphologyEx(s2,cv2.MORPH_OPEN,k); shipm=s2.astype(np.float32)/255
# --- маленькие корабли: стираем с фона, вырезаем первый
fleet=[poly((1286,128),(1318,96),(1370,78),(1368,92),(1450,60),(1452,72),(1350,122),(1300,134)),poly((1163,334),(1182,308),(1214,302),(1212,312),(1262,294),(1262,304),(1200,332),(1172,338)),
 poly((1128,400),(1150,374),(1182,366),(1182,376),(1290,328),(1290,335),(1200,374),(1172,390),(1160,398),(1138,402)),poly((1618,450),(1640,424),(1680,406),(1682,420),(1773,376),(1773,392),(1668,438),(1630,454))]
hole=np.zeros((H,W),np.uint8)
for m in fleet: hole|=cv2.dilate(m,k,iterations=2)
hole[shipm>0]=0
cl=cv2.cvtColor(cv2.inpaint(cv2.cvtColor(pic,cv2.COLOR_RGB2BGR),hole,7,cv2.INPAINT_TELEA),cv2.COLOR_BGR2RGB)
# шум и звёзды в заплатку неба, чтобы не было гладких пятен
rng=np.random.default_rng(3); n=blur(rng.normal(0,1,(H,W)),1.0)[...,None]*3; h=blur(hole/255.,2)[...,None]
cl=np.clip(cl+n*h,0,255).astype(np.uint8)
bx=(1282,70,1384,140); c=f[bx[1]:bx[3],bx[0]:bx[2]]; bg=cl[bx[1]:bx[3],bx[0]:bx[2]].astype(np.float32)/255
body=poly((1287,129),(1297,116),(1316,98),(1330,95),(1366,82),(1364,88),(1350,100),(1347,112),(1340,124),(1316,127),(1300,130))[bx[1]:bx[3],bx[0]:bx[2]]
al=blur(body/255.,.7); sp=np.dstack([np.clip(c,0,1),al]); sp[...,:3]=np.where(al[...,None]>.02,c,0.2)
sp=(sp*255).astype(np.uint8); sp=np.dstack([twice(sp[...,:3].copy()),cv2.resize(sp[...,3],None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC)])
Image.fromarray(sp,'RGBA').save(os.path.join(OUT,'fighter.webp'),quality=92,method=6)
Image.fromarray(twice(cl)).save(os.path.join(OUT,'tide.webp'),quality=80,method=6)
# --- маски
hor=690.
rocks=poly((0,628),(45,622),(80,615),(110,632),(120,670),(145,683),(180,688),(200,708),(212,725),(150,727),(115,712),(100,715),(70,705),(0,715))|poly((1630,770),(1640,740),(1670,735),(1690,695),(1740,667),(1774,675),(1774,790),(1740,795),(1660,795),(1650,785))
lum=.3*r+.5*g+.2*b
foam=ss(.22,.45,lum)*ss(.0,.12,g-r+.08)*(ss(545,580,yy)*(yy<735)*ss(260,200,xx)+ss(610,640,yy)*(yy<800)*ss(1600,1640,xx))
sea=np.maximum(ss(hor+2,hor+14,yy)*(1-blur(rocks/255.,3)),.55*blur(foam,3))
flame=(poly((1360,372),(1415,376),(1400,440),(1350,600),(1318,600),(1350,440))|poly((1496,330),(1550,338),(1530,400),(1470,520),(1425,520),(1478,400)))/255.
eng=blur(flame*ss(.55,.95,r)*ss(.25,.6,g),4)*1.25
planet=((xx-215)**2+(yy-280)**2)<214**2
aur=blur(ss(.05,.25,g-r)*ss(.12,.3,g)*(yy<175)*(xx<665)*(~planet)*((xx<385)|(yy<160-(xx-380)*.36)),5)*1.2
rockhi=poly((1420,690),(1470,632),(1485,628),(1500,650),(1540,680),(1560,650),(1600,650),(1625,600),(1650,550),(1675,565),(1690,600),(1715,585),(1740,540),(1755,500),(1774,498),(1774,700),(1420,700))
warm=ss(.02,.22,blur(r-.75*b,6))
cloud=warm*(1-cv2.dilate(shipm,k,iterations=5))*(1-blur(rockhi/255.,4))*(yy<hor-3)*ss(1130,1260,xx); cloud=blur(cloud,5)
near=cv2.dilate(np.maximum(shipm,hole/255.),k,iterations=8)
lum=(.3*cl[...,0]+.5*cl[...,1]+.2*cl[...,2])/255.; bl=blur(lum,3); star=(1-near)*ss(.05,.14,lum-bl)*(yy<440)*(xx>380)*(xx<1330)*(((xx-215)**2+(yy-280)**2)>228**2)*(blur(warm,10)<.03)*((xx<1180)|(yy<230))*(1-blur(cv2.dilate((aur>.1).astype(np.uint8),k,iterations=6).astype(np.float32),3))
# кольцо планеты — не звёзды
star=star*(b>.35)*(yy>0); star[(yy<250-(xx-420)*.28)&(xx<1050)&(yy>-0)&(yy>200-(xx-420)*.47)]=0
q8=(star>.15).astype(np.uint8); cnt,lab,stt,_=cv2.connectedComponentsWithStats(q8)
star=np.where(np.isin(lab,[i for i in range(1,cnt) if stt[i,cv2.CC_STAT_AREA]<=45 and max(stt[i,2],stt[i,3])<10]),star,0); star=cv2.dilate(star.astype(np.float32),k,iterations=2)
def small(m,sz=(444,222)): return np.clip(cv2.resize(np.clip(m,0,1).astype(np.float32),sz,interpolation=cv2.INTER_AREA),0,1)
top=np.dstack([small(sea),small(eng),small(shipm)]); bot=np.dstack([small(cloud),small(aur),small(star)*1.6])
m=(np.clip(np.vstack([top,bot]),0,1)*31+.5).astype(np.uint8)*8.22
Image.fromarray(np.clip(m,0,255).astype(np.uint8)).save(os.path.join(OUT,'tide-mask.webp'),lossless=True,quality=100,method=5,exact=True)
for n in ('tide.webp','tide-mask.webp','fighter.webp'): print(n, os.path.getsize(os.path.join(OUT,n)))
