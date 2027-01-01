# Нашивки 1–20
from stitch import *
NAVY,DEEP,TEAL,AQUA,FOAM,CREAM='#13294b','#0c4a63','#12788c','#37c3d4','#eaf6f2','#f6e3b8'
GOLD,AMBER,ORANGE,CORAL,RED,WINE='#f4b731','#ffd76a','#f2792b','#f2605a','#cf2f3c','#5a1a33'
PINK,VIOLET,PLUM,INDIGO,GREEN,LEAF='#f79cb8','#8b5fd0','#3c2464','#3a4bb0','#2f9e67','#a5d45c'
BROWN,TAN,STEEL,SILVER,INK,WHITE='#7b4a2a','#d9a066','#6f88a0','#c4d3dd','#101827','#fffaf0'
SKIN='#f0bb90'
ALL={}
def patch(n,shape,bg,edge):
    def deco(f):
        def go():
            p=Patch(shape,bg,edge,seed=n); f(p); return p
        ALL[n]=go; return go
    return deco
def ball(p,x,y,r,col=CREAM,hi=WHITE):
    p.F(ell(x,y,r),col,35,bulge=3.2); p.S(ell(x,y,r*.62,a0=200,a1=262,n=20),[.5,r*.2+1,.5],hi,lift=.4)
def life(p,x,y,s):
    p.F(sm([(x,y-s),(x+s*.72,y),(x,y+s),(x-s*.72,y)],t=.12),ORANGE,60,bulge=2.6,col2=RED)
    p.F(sm([(x-s*.06,y-s*.72),(x+s*.12,y-s*.1),(x-s*.1,y+s*.05),(x-s*.46,y)],t=.15),AMBER,-30,bulge=.8,L=30)
def paddle(p,x,y,w,rot=0):
    p.F(T(rr(0,0,w,14,7),x,y,1,rot),STEEL,0,bulge=2.4,col2=NAVY); p.F(T(rr(0,-1.5,w*.46,6,3),x,y,1,rot),AQUA,0,bulge=1.4,L=30)
    for k in(-1,1): p.F(T(rr(k*(w/2-6),0,8,12,4),x,y,1,rot),GOLD,90,bulge=1.6,L=30)
def boat(p,x,y,s=1,rot=0):
    p.F(T(sm([(-34,-4),(-30,2),(30,2),(34,-4),(27,13),(0,17),(-27,13)],t=.3),x,y,s,rot),'#2c62a6',0,bulge=2,col2=NAVY)
    p.S(T(sm([(-37,-9),(-33,0),(0,3),(33,0),(37,-9)],False),x,y,s,rot),4.4*s+.6,GOLD)
def saucer(p,x,y,s=1,rot=0,lit=True):
    p.F(T(ell(0,-8,14,14),x,y,s,rot),AQUA if lit else STEEL,70,bulge=2.6,col2=TEAL if lit else INK)
    p.S(T(ell(-3,-11,8,a0=190,a1=260,n=14),x,y,s,rot),[.5,2.6*s,.5],WHITE,lift=.4)
    p.F(T(ell(0,3,34,10.5),x,y,s,rot),SILVER,0,bulge=2.4,col2=STEEL)
    for k in(-2,-1,0,1,2): p.F(T(ell(k*12,4+1.6*(2-abs(k)),2.9),x,y,s,rot),(AMBER if lit else '#4a5a6a'),0,bulge=1,L=30)
def bub(p,x,y,r): p.O(ell(x,y,r),'#a9e6ee',1.7); p.S(ell(x,y,r*.55,a0=190,a1=250,n=12),[.4,1.7,.4],WHITE,lift=.3)
def spark(p,x,y,s,col=WHITE): p.F(star(x,y,s,s*.24,4,soft=.1),col,45,bulge=1,L=30,lift=.5)
def fish(p,x,y,s=1,rot=0,flip=False,col=SILVER,dark=STEEL,fin=AQUA,belly=WHITE,eye='dot',scales=True,mouth=1):
    q=lambda a:T(a,x,y,s,rot,flip); an=(lambda a:(180-a if flip else a)+rot)
    p.F(q(sm([(26,0),(36,-10),(52,-22),(50,-6),(44,0),(51,8),(52,21),(36,10)],t=.45)),fin,an(-8),L=30,bulge=1.4)
    p.F(q(sm([(-12,-15),(-4,-32),(10,-34),(24,-24),(26,-8)],t=.45)),fin,an(68),L=30,bulge=1.2)
    p.F(q(sm([(-2,14),(4,30),(16,30),(16,12)],t=.45)),fin,an(100),L=30,bulge=1.2)
    p.F(q(sm([(-38,1),(-28,-14),(-8,-21),(14,-17),(30,-6),(33,0),(30,6),(14,16),(-8,19),(-28,13)],t=.5)),col,an(10),bulge=3)
    p.F(q(sm([(-33,7),(-10,8),(14,6),(30,3),(28,7),(12,15),(-8,18.4),(-26,13)],t=.45)),belly,an(4),bulge=1.4,L=20,lift=.35)
    if scales:
        for i,(a,b) in enumerate([(0,-9),(0,1),(10,-11),(10,-2),(10,7),(20,-6),(20,3)]): p.S(q(ell(a,b,5,5.5,a0=-75,a1=75,n=14)),[.4,2,.4],dark,lift=.25)
    p.S(q(sm([(-15,-13),(-10,-2),(-15,11)],False)),[.6,2.4,.6],dark,lift=.3)
    p.F(q(sm([(-9,5),(4,2),(9,8),(2,13),(-7,11)],t=.5)),fin,an(20),L=30,bulge=1.2)
    ex,ey=-24,-4
    if eye in('dot','side','grump'):
        p.F(q(ell(ex,ey,6.4)),WHITE,an(0),bulge=1.4,L=30); g={'dot':(-1,0),'side':(2.2,1.5),'grump':(-1,1.6)}[eye]; p.F(q(ell(ex+g[0],ey+g[1],3.5)),INK,0,bulge=.8,L=30,lift=.35); p.S(q(sm([(ex-2.4,ey-2),(ex-.8,ey-2.6)],False)),1.5,WHITE,lift=.4)
    if eye=='happy': p.S(q(sm([(ex-6,ey+2),(ex,ey-4),(ex+6,ey+2)],False)),[1.6,2.8,1.6],INK)
    if eye=='grump': p.S(q(sm([(ex-9,ey-3),(ex-1,ey-6),(ex+8,ey-11)],False)),[2,4,2],INK)
    if mouth>0: p.S(q(sm([(-37,4),(-32,8),(-26,7)],False)),[.8,2.2,.6],INK,lift=.3)
    elif mouth<0: p.S(q(sm([(-37,8),(-32,4.5),(-26,8)],False)),[.8,2.4,.6],INK,lift=.3)
DIG={'0':[ell(0,0,8.4,13)],'1':[sm([(-6,-7),(0,-10),(3,-13.5)],False),sm([(3,-13),(2.4,0),(3,13)],False)],'2':[sm([(-8,-7),(-4,-12.4),(3,-12.6),(7.6,-7),(4,1),(-3,7),(-8,12.6)],False),sm([(-8,12.6),(0,12),(9,12.8)],False)],
 '3':[sm([(-7,-10),(0,-13),(7,-8.5),(4.6,-2.4),(-1,-1)],False),sm([(-1,-1),(6,1.2),(8,7),(3,12.6),(-4,12.6),(-8.4,8.6)],False)],'6':[sm([(6,-12.6),(-3,-8),(-8,2),(-7,9),(0,13),(7,9.6),(7,3),(1,-1),(-6,3)],False)],'7':[],
 'A':[sm([(-8,13),(-4,0),(0,-13)],False),sm([(0,-13),(4,0),(8,13)],False),sm([(-5,4),(0,4.4),(5,4)],False)],'Я':[sm([(6,-13),(5.6,0),(6,13)],False),sm([(6,-12.4),(-3,-12),(-6.6,-6),(-2,-.4),(6,0)],False),sm([(-1,0),(-4,7),(-7.6,13)],False)]}
def text(p,s,x,y,k=1,w=5.4,col=CREAM,gap=22,under=INK):
    x0=x-gap*k*(len(s)-1)/2
    for lay,(c,ww) in enumerate(((under,w+4.2),(col,w))):
        if c is None: continue
        for i,ch in enumerate(s):
            for d in DIG[ch]: p.S(T(d,x0+i*gap*k,y,k),ww,c,closed=(ch=='0'),lift=.3 if lay==0 else .9,bulge=.3 if lay==0 else 1.9)
def night(p,seed=1,n=9,y1=110,skip=()):
    for i in range(n):
        a,b=float(rnd(i,seed)),float(rnd(i,seed+9)); x,y=24+a*152,26+b*(y1-26)
        if p.inside(x,y) and not any(x0<x<x1 and y0<y<y2 for x0,y0,x1,y2 in skip): p.F(ell(x,y,1.5+float(rnd(i,seed+4))*.9),'#f8e9b8',0,bulge=.8,L=30,lift=.3)

@patch(1,'round',NAVY,GOLD)
def a1(p):
    p.F(sea(128,4,46,.6),TEAL,4,col2=DEEP); p.S(crest(128,4,46,.6),4,FOAM)
    p.F(sm([(40,36),(66,31),(94,34),(90,46),(97,54),(89,66),(62,67),(41,63)],t=.3),ORANGE,12,bulge=2.4); p.F(sm([(104,38),(130,32),(160,40),(158,68),(128,72),(100,70),(107,58),(100,48)],t=.3),ORANGE,-14,bulge=2.4,col2=RED)
    for a in([(52,42),(62,40),(76,41)],[(118,43),(132,40),(146,43)]): p.S(sm(a,False),[.8,3,.8],AMBER)
    for x,y,r in((86,82,4),(112,84,5),(99,76,3)): p.F(star(x,y,r+2,r,4),AMBER,20,L=30)
    for d,w in(([(66,134),(54,112),(38,104)],7),([(78,130),(74,106),(62,90)],8),([(122,130),(126,106),(138,90)],8),([(134,134),(146,112),(162,104)],7)): p.S(sm(d,False),[w,w*.8,1.4],FOAM,col2=AQUA)
    for x,y,s,r in((36,94,5,-30),(60,80,5.5,-15),(140,80,5.5,15),(164,94,5,30)): p.F(drop(x,y,s,r),AQUA,90,L=30)
    ball(p,100,116,17); p.F(sm([(62,138),(80,130),(100,134),(120,130),(138,138),(120,147),(100,149),(80,147)],t=.5),AQUA,0,bulge=1.6); p.S(sm([(64,138),(82,145),(100,147),(118,145),(136,138)],False),[1,4,1],FOAM)
@patch(2,'round',WINE,ORANGE)
def a2(p):
    for i in range(9):
        a=math.radians(200+i*17.5); x,y=100+74*math.cos(a),104+74*math.sin(a); p.F(drop(x,y,5.5,math.degrees(a)+90),(AMBER,ORANGE)[i%2],90,L=30)
    body=sm([(150,152),(110,164),(66,158),(52,134),(78,118),(118,122),(142,108),(134,86),(104,82),(82,74)],False,k=24)
    p.S(body,[2,11,17,20,21,21,21,20,19,17],ORANGE,bulge=4,col2=RED,tw=1.9); p.S(body+[0,2.5],[.4,3,6,7,7,7,7,7,6,5],AMBER,bulge=.8,tw=1.9,lift=.3)
    p.F(sm([(104,46),(92,62),(74,60),(60,72),(54,86),(70,92),(92,90),(104,80),(110,62)],t=.5),ORANGE,20,bulge=3.4,col2=RED)
    for d in([(98,60),(108,46),(104,32)],[(106,68),(122,58),(124,42)],[(107,78),(126,76),(136,64)]): p.S(sm(d,False),[8,6,1],AMBER,col2=ORANGE)
    p.F(ell(83,70,6.4),WHITE,0,L=30); p.F(ell(81.4,71,3.2),INK,0,L=30,lift=.3); p.S(sm([(74,63),(84,60),(93,63)],False),[1,3.6,1],WINE)
    p.S(sm([(58,84),(70,86),(84,82)],False),[1,2.6,.8],WINE); p.S(sm([(56,87),(46,92),(38,90)],False),2.4,CORAL); p.S(sm([(46,92),(40,97)],False),2.2,CORAL)
@patch(3,'round',DEEP,GOLD)
def a3(p):
    p.F(sea(140,4,40),INDIGO,3,col2=NAVY); p.S(crest(140,4,40),4,AQUA); p.S(crest(154,3,34,1.4),2.6,AQUA)
    cols=[ORANGE,FOAM,PINK,LEAF,RED,STEEL,GOLD,GREEN,AQUA,VIOLET]
    for i,c in enumerate(cols):
        a=math.radians(180+18*i+9); p.F(ell(100+71*math.cos(a),112+71*math.sin(a),6.4),c,30,bulge=2.6); p.S(ell(100+71*math.cos(a),112+71*math.sin(a),3.8,a0=200,a1=260,n=10),[.4,1.7,.4],WHITE,lift=.3)
    p.S(sm([(100,170),(100.8,120),(100,72)],False),7,GOLD); p.S(sm([(72,80),(74,98),(86,110),(100,112),(114,110),(126,98),(128,80)],False),7.5,GOLD)
    for x,y in((72,74),(128,74),(100,66)): p.F(sm([(x,y-17),(x+10,y+5),(x,y+1),(x-10,y+5)],t=.2),AMBER,90,L=30,bulge=2)
    p.S(sm([(86,124),(100,126),(114,124)],False),6,RED); p.S(crest(147,4,40),3.4,FOAM)
@patch(4,'round',NAVY,AQUA)
def a4(p):
    night(p,3,16,176,[(50,60,146,156),(108,20,162,80)]); ring=T(ell(0,0,72,20,a0=180,a1=360),100,110,1,-20); p.S(ring,[4,3,3,4],GOLD)
    p.F(ell(100,108,43),'#2b83c6',18,bulge=4,col2=INDIGO)
    for c in([(74,78),(92,70),(104,78),(98,92),(88,98),(84,112),(74,104),(66,92)],[(112,96),(130,90),(140,102),(134,122),(120,134),(112,118)],[(84,128),(98,124),(104,134),(94,143),(82,140)]): p.F(sm([(100+(x-100)*.93,108+(y-104)*.93) for x,y in c],t=.5),GREEN,-20,bulge=1.6,col2=LEAF)
    p.S(T(ell(0,0,72,20,a0=0,a1=180),100,110,1,-20),[4,6,6,4],GOLD); x,y=135,50
    p.xf=(-7,4,.84,135,62)
    p.F(sm([(x-20,y+8),(x+20,y+4),(x+13,y+17),(x-13,y+19)],t=.3),RED,0,L=30); p.S(sm([(x-1,y+8),(x-3,y-24)],False),2.6,BROWN); p.F(sm([(x+1,y-22),(x+17,y+1),(x+2,y+3)],t=.35),FOAM,60,L=30); p.F(sm([(x-6,y-15),(x-5,y+4),(x-17,y+5)],t=.35),CREAM,110,L=30)
@patch(5,'round',DEEP,CREAM)
def a5(p):
    for i,(c,d,f) in enumerate([('#ff9d2e',RED,AMBER),('#7fc0ff',INDIGO,FOAM),('#3fe0a0',GREEN,LEAF),('#ff6aa6',WINE,PINK),('#6f93ff',INDIGO,AQUA),('#ff5a2c',WINE,GOLD),('#c08bff',PLUM,PINK)]):
        a=i*360/7-90; r=math.radians(a); fish(p,100+53*math.cos(r),100+53*math.sin(r),.56,a+90,False,c,d,f,CREAM,scales=False)
    p.F(star(100,100,17,8.5),GOLD,20,bulge=2.6); 
    for x,y,r in((78,92,3),(121,108,3.4),(98,125,2.6)): bub(p,x,y,r)
@patch(6,'round','#33204f',ORANGE)
def a6(p):
    night(p,5,18,100,[(56,24,190,150)]); q=lambda a:T(a,104,112,1,-38)
    for d,w in(([(4,-52),(-8,-64),(0,-76),(-14,-86)],[5,10,13,4]),([(-22,-50),(-34,-60),(-28,-70)],[4,9,3])): p.S(q(sm(d,False)),w,'#8d86a8',lift=.3)
    for x in(-20,6): p.F(q(rr(x,-37,15,28,3)),ORANGE,52,bulge=3,col2=RED); p.S(q(sm([(x-8,-46),(x,-45),(x+8,-46)],False)),5,INK)
    p.F(q(rr(-6,-19,78,17,4)),FOAM,-38,bulge=2.4,col2=SILVER)
    for i in range(6): p.F(q(ell(-37+i*12.4,-19,3.4)),AMBER,0)
    p.F(q(sm([(-70,-10),(-20,-9),(40,-10),(78,-18),(66,8),(50,24),(-20,28),(-70,28)],t=.35)),'#3d5f8a',-38,bulge=3.4,col2=INK)
    p.F(q(sm([(-70,14),(0,14),(58,12),(50,24),(-20,28),(-70,28)],t=.3)),RED,-38,bulge=1.8,lift=.3); p.S(q(sm([(-70,-9),(0,-8),(42,-9.6),(77,-17)],False)),4,GOLD)
    for i in range(4): p.O(q(ell(-8+i*15,2,4.6)),SILVER,2); p.F(q(ell(-8+i*15,2,3)),AMBER,0,lift=.2)
    p.S(q(sm([(26,-8),(20,-1),(28,6),(21,15),(27,25)],False,t=.1)),[4.6,4,3.4,2.6,1],INK,lift=.5)
    p.F(sea(138,5,44,1),TEAL,3,col2=DEEP); p.S(crest(138,5,44,1),4.6,FOAM); p.S(crest(154,3,36,0),2.8,AQUA); p.S(crest(168,3,30,2),2.4,AQUA)
@patch(7,'round',TEAL,GOLD)
def a7(p):
    p.F(sea(40,3,40),DEEP,3,col2=INK); p.S(crest(40,3,40),3.6,FOAM)
    for i in range(4): p.O(ell(100+(-1)**i*1.2,38+i*11,4 if i%2 else 5.4,6.6),SILVER,3)
    p.S(sm([(100,78),(100.6,120),(100,164)],False),10,SILVER,bulge=3); p.S(sm([(76,88),(100,90),(124,88)],False),8,SILVER)
    p.S(sm([(48,132),(62,156),(100,168),(138,156),(152,132)],False),[7,11,13,11,7],SILVER,bulge=3.4)
    for k in(-1,1): p.F(sm([(100+k*62,132),(100+k*47,122),(100+k*50,140)],t=.2),SILVER,60*k,L=30,bulge=2)
    p.F(sm([(22,102),(60,96),(100,95),(140,96),(178,102),(170,114),(176,128),(140,124),(100,122),(60,124),(24,128),(30,114)],t=.3),RED,2,bulge=2,lift=1.2); text(p,'1000',100,110,.72,4.6,CREAM,24,WINE)
    for x,y,r in((44,72,3.4),(154,70,4),(160,84,2.6)): bub(p,x,y,r)
@patch(8,'round','#1b1f58',SILVER)
def a8(p):
    pts=[(38,86),(56,66),(78,64),(94,48),(112,60),(136,58),(128,36)]
    p.S(sm(pts,False,t=.2),1.8,'#8fa0ff',lift=.3)
    for i,(x,y) in enumerate(pts): p.F(star(x,y,7.5 if i!=3 else 11,3.4 if i!=3 else 5),(CREAM,GOLD)[i==3],20,L=30,bulge=1.4)
    p.S(sm([(100,130),(84,172)],False),5.4,BROWN); p.S(sm([(104,130),(124,172)],False),5.4,BROWN); p.S(sm([(102,130),(103,176)],False),5,TAN)
    g=lambda a:T(a,100,120,1,-28); p.F(g(rr(-30,0,34,17,4)),BROWN,62,bulge=3); p.F(g(rr(4,0,44,23,4)),GOLD,62,bulge=3.6,col2=ORANGE); p.F(g(rr(38,0,32,30,5)),BROWN,62,bulge=4); p.S(g(sm([(53,-15),(55,0),(53,15)],False)),5,AMBER); p.S(g(sm([(-48,-8),(-49,0),(-48,8)],False)),5,AMBER)
    p.F(ell(100,132,7),AMBER,0,L=30,bulge=2.4)
@patch(9,'shield',INDIGO,GOLD)
def a9(p):
    for k in range(9):                                        # чужие снаряды пролетели мимо и воткнулись вокруг
        a=math.radians(-90+(k-4)*27); c,q=math.cos(a),math.sin(a); r0,r1=52,66
        p.S(sm([(100+c*r0,98+q*r0),(100+c*(r0+7)-q*1.6,98+q*(r0+7)+c*1.6),(100+c*r1,98+q*r1)],False),[1,4.6,1],AMBER,lift=.3)
    p.F(ell(100,100,42),FOAM,35,bulge=5,col2='#9fc4e8'); p.S(ell(100,100,34,a0=196,a1=250,n=24),[.6,5,.6],WHITE,lift=.4)
    p.S(sm([(58,86),(76,82),(100,84),(124,82),(142,86)],False),4,INK,lift=.5)
    for m in(-1,1):
        g=lambda a:np.array([(100+m*(x-100),y) for x,y in a]); p.F(g(sm([(103,84),(118,81),(135,84),(134,98),(122,106),(109,102)],t=.42)),INK,20*m,bulge=2.6,lift=.6,col2='#2a3560')
        p.S(np.array([(100+m*18-7,96),(100+m*18+1,87)]),[1,3.4],'#7fd0ff',lift=.3); p.S(np.array([(100+m*18+1,98),(100+m*18+7,90)]),[1,2],'#7fd0ff',lift=.3)
    p.S(sm([(84,117),(98,124),(112,121),(120,112)],False),[1,4,4,1],INK,lift=.4); p.S(sm([(118,109),(123,112),(124,117)],False),[.8,2,.8],INK,lift=.3)
    for x,y,s in((144,136,12),(56,138,8),(100,162,9)): spark(p,x,y,s,WHITE)
@patch(10,'shield','#2a1a4a',ORANGE)
def a10(p):
    p.F(sea(142,5,42,1),DEEP,3,col2=INK); p.S(crest(142,5,42,1),4,AQUA); p.S(crest(158,3,34),2.6,TEAL)
    p.S(sm([(100,14),(103,26),(98,38),(101,47)],False),2.8,CREAM,slant=1)
    for d in([(100,30),(110,34),(114,44)],[(100,34),(90,38),(88,48)],[(99,40),(108,46)]): p.S(sm(d,False),[1.7,1.4,.8],CREAM)
    life(p,100,84,38); spark(p,126,58,9); spark(p,76,108,6)
    for x,y,s in((62,138,1),(136,146,.8)): p.F(sm([(x-16*s,y+10*s),(x-6*s,y-14*s),(x+6*s,y-24*s),(x+7*s,y-6*s),(x+14*s,y+10*s)],t=.4),STEEL,70,bulge=2,col2=INK); p.S(crest(y+9*s,2,20,1,x-22*s,x+20*s),3,FOAM)
@patch(11,'shield',TEAL,CREAM)
def a11(p):
    p.F(sm([(48,152),(74,146),(126,146),(152,152),(140,176),(60,176)],t=.4),RED,0,bulge=2.6,col2=WINE); p.S(sm([(46,152),(76,148),(124,148),(154,152)],False),5,GOLD)
    for x in(72,100,128): p.F(star(x,161,6.6,3),AMBER,0)
    p.xf=(5,1,.86,100,152); p.F(sm([(60,138),(44,130),(36,140),(48,148),(66,150)],t=.45),'#4a5f86',-20,bulge=2)
    p.F(sm([(120,40),(130,46),(134,58),(131,72),(130,92),(132,118),(124,142),(98,150),(66,148),(62,134),(82,120),(92,100),(96,78),(98,62),(92,56),(84,52),(84,45),(94,41),(106,37)],t=.45),'#6d86b4',78,bulge=5,col2='#3b4d78')
    p.F(sm([(98,64),(100,82),(98,104),(88,124),(76,138),(92,144),(108,136),(116,112),(114,84),(108,66)],t=.45),'#a9bddb',80,bulge=1.8,lift=.35)
    p.F(sm([(116,112),(130,126),(146,146),(130,150),(112,138),(104,122)],t=.45),'#4a5f86',50,bulge=2.6,lift=.9)
    p.F(ell(112,52,5.4),WHITE,0,bulge=1.4); p.F(ell(110.6,51,3.2),INK,0,lift=.3); p.F(ell(109.6,49.8,1.1),WHITE,0,lift=.3); p.F(ell(85,46,4.2,3.6),INK,0,lift=.6)
    for d in([(92,53),(84,60),(74,62)],[(94,55),(88,64),(80,68)],[(97,56),(94,66),(88,72)]): p.S(sm(d,False),[1.5,1.2,.6],INK,lift=.4)
    p.S(sm([(90,57),(100,60),(108,58)],False),[.7,2.2,.7],INK,lift=.3)
    ball(p,76,31,13.5,AMBER); p.S(sm([(66,28),(76,31),(88,27)],False),[1,5,1],CORAL,lift=.3)
    for r in(20,): p.S(ell(76,31,r,a0=130,a1=190,n=16),[.7,2.8,.7],FOAM); p.S(ell(76,31,r,a0=-60,a1=10,n=16),[.7,2.8,.7],FOAM)
@patch(12,'shield',NAVY,RED)
def a12(p):
    p.F(star(100,100,78,46,11,-90,.2),RED,30,bulge=2,col2=ORANGE); p.F(star(100,100,58,34,11,-74,.2),ORANGE,-20,bulge=2,col2=GOLD); p.F(star(100,100,38,22,9,-80,.25),AMBER,50,bulge=2.4,col2=WHITE)
    for x,y,a,c in((52,52,-30,AQUA),(146,50,24,LEAF),(40,104,12,PINK),(160,104,-20,VIOLET),(66,150,34,GOLD),(136,150,-28,AQUA),(98,30,6,CORAL)):
        p.F(T(rr(0,0,24,13,3),x,y,1,a),c,a,bulge=2.6,lift=1.1); p.S(T(sm([(-8,-3.4),(0,-4),(7,-3.4)],False),x,y,1,a),[.6,2,.6],WHITE,lift=.3)
    p.F(ell(100,100,11),INK,30,bulge=3); p.S(sm([(94,94),(98,92)],False),2.6,WHITE)
@patch(13,'shield','#0f5f78',CORAL)
def a13(p):
    for a,w in(([(82,122),(60,132),(40,122),(36,104),(44,96)],13),([(118,122),(140,132),(160,122),(164,104),(156,96)],13),([(88,130),(72,152),(52,154),(46,144)],13),([(112,130),(128,152),(148,154),(154,144)],13),([(95,132),(90,160),(78,170)],12),([(105,132),(110,160),(122,170)],12)): p.S(sm(a,False),[w,w*.9,w*.7,w*.45,3],CORAL,bulge=3.4,col2=RED)
    p.F(sm([(100,66),(126,74),(136,98),(126,124),(116,136),(84,136),(74,124),(64,98),(74,74)],t=.5),CORAL,15,bulge=4.4,col2=RED)
    for k in(-1,1): p.F(ell(100+k*14,102,9,10.5),WHITE,0,L=30,bulge=2); p.F(ell(100+k*13,98,4.6),INK,0,L=30,lift=.3); p.F(ell(100+k*13-1.6,96,1.5),WHITE,0,L=30,lift=.3); p.F(ell(100+k*25,116,4.6,3),PINK,0,L=30,lift=.3)
    p.S(sm([(92,119),(100,125),(108,119)],False),[1,3,1],WINE)
    for x,y,c in((48,64,AMBER),(100,36,FOAM),(152,64,LEAF)): ball(p,x,y,14,c)
    p.S(sm([(60,44),(72,34),(82,30)],False),[.6,2.6,.6],FOAM); p.S(sm([(118,30),(130,34),(141,44)],False),[.6,2.6,.6],FOAM)
@patch(14,'shield','#251b52',AQUA)
def a14(p):
    night(p,7,12,110,[(66,20,150,70),(116,56,160,120)]); p.S(sm([(76,154),(108,160),(138,142),(146,112),(136,84)],False),[4,9,11,11,10],GOLD,col2=ORANGE,bulge=2.4); p.F(sm([(120,92),(130,62),(156,84)],t=.15),ORANGE,60,L=30,bulge=2)
    saucer(p,112,48,1.05,-14); 
    for i in range(10): a=math.radians(i*36+8); p.S(np.array([(68+18*math.cos(a),122+18*math.sin(a)),(68+34*math.cos(a+.05),122+34*math.sin(a+.05))]),[7,1.2],VIOLET)
    p.F(ell(68,122,23),PLUM,30,bulge=4.4,col2=INK); p.F(ell(61,118,5),WHITE,0,L=30); p.F(ell(76,118,5),WHITE,0,L=30); p.F(ell(63,116,2.5),INK,0,L=30,lift=.3); p.F(ell(78,116,2.5),INK,0,L=30,lift=.3); p.F(ell(69,131,4,4.8),CORAL,0,L=30)
@patch(15,'shield',DEEP,STEEL)
def a15(p):
    p.F(sea(146,4,60,1),TAN,4,col2=BROWN); p.S(sm([(48,152),(46,128),(38,112)],False),[7,5,2.4],CORAL); p.S(sm([(47,136),(56,122),(55,106)],False),[5,4,2],CORAL)
    saucer(p,104,134,1.25,6,False); saucer(p,88,104,1.05,-10,False); saucer(p,112,72,.95,16,False)
    p.S(sm([(76,140),(84,130),(80,124)],False),1.8,INK); p.S(sm([(120,66),(126,76),(122,82)],False),1.8,INK)
    cx,cy=119,49; p.F(ell(cx,cy,11,8),RED,0,bulge=2.6); 
    for k in(-1,1): p.S(sm([(cx+k*9,cy-2),(cx+k*17,cy-9),(cx+k*13,cy-16)],False),[3,5.4,4],RED); p.S(sm([(cx+k*4,cy-6),(cx+k*4,cy-12)],False),1.8,RED); p.F(ell(cx+k*4,cy-13,2.6),WHITE,0,L=30); p.F(ell(cx+k*4,cy-13,1.2),INK,0,lift=.2); p.S(sm([(cx+k*9,cy+4),(cx+k*15,cy+8)],False),2,RED)
    for x,y,r in((158,72,5),(152,56,3.4),(60,62,3.6),(54,46,5)): bub(p,x,y,r)
def horse(p,x,y,s=1,flip=False,col=CORAL,dark=RED,belly=PINK,hat=NAVY):
    q=lambda a:T(a,x,y,s,0,flip); w=lambda *a:[v*s for v in a]
    p.F(q(sm([(15,0),(34,-8),(38,6),(33,20),(16,16)],t=.5)),AMBER,-10,L=30,bulge=1.4,col2=ORANGE)
    p.S(q(sm([(-4,-28),(10,-14),(13,8),(4,28),(-2,44),(6,58),(18,54),(16,44),(9,46)],False,k=24)),w(17,24,30,25,17,12,9,7,4),col,bulge=4.2,tw=1.8)
    p.S(q(sm([(-7,-16),(-1,2),(-4,20),(-7,32)],False,k=24)),w(5,12,12,4),belly,bulge=1.4,lift=.3)
    for i in range(5): p.S(q(sm([(-6+i*.6,-12+i*9.5),(5,-10+i*9.5),(16-i*1.6,-13+i*9.5)],False)),[.5,1.9,.5],dark,lift=.25)
    p.F(q(sm([(8,-52),(12,-36),(0,-26),(-13,-28),(-20,-32),(-42,-29),(-43,-36),(-22,-43),(-12,-54)],t=.5)),col,8,bulge=3.4)
    p.F(q(ell(-10,-42,5.6)),WHITE,0,L=30,bulge=1.4); p.F(q(ell(-11.4,-41.4,2.9)),INK,0,L=30,lift=.3)
    if hat: p.F(q(sm([(-22,-50),(-14,-66),(8,-68),(16,-50),(-2,-47)],t=.35)),hat,0,bulge=2.4); p.S(q(sm([(-25,-49),(-4,-46),(18,-49)],False)),w(3,5,3),GOLD); p.S(q(sm([(2,-66),(12,-80),(26,-76),(30,-64)],False)),w(4,8,8,1.5),RED)
@patch(16,'shield','#17427c',RED)
def a16(p):
    for i in range(40):
        a,b=float(rnd(i,3)),float(rnd(i,8))
        if p.inside(24+a*152,33+b*130,18) and not(44<24+a*152<152): p.S(sm([(24+a*152,28+b*130),(27+a*152+4*math.cos(i),32+b*130),(28+a*152,37+b*130)],False),2.8,(GOLD,PINK,LEAF,AQUA,FOAM)[i%5],lift=.3)
    horse(p,92,112,1.02); p.S(sm([(104,101),(122,108),(138,98),(134,82),(119,69)],False),[9,9,8.4,7.4,6.4],CORAL,bulge=3,lift=1.1); p.F(sm([(124,75),(116,60),(106,58),(105,64),(112,74)],t=.45),PINK,60,bulge=2.2,lift=.9)
    p.S(sm([(40,176),(70,166),(100,172),(130,166),(160,150)],False),[1,5,6,5,1],GOLD)
def puddle(p,y=146): p.F(sea(y,3,48,.4),TEAL,3,col2=DEEP); p.S(crest(y,3,48,.4),3.6,FOAM)
@patch(17,'scallop','#2a6f9c',GOLD)
def a17(p):
    for i in range(7): x=36+i*21; y=38+(i*29)%34; p.F(drop(x,y,4.6,12),FOAM,90,L=30)
    for dx,r in((0,0),(44,0)):
        q=lambda a:T(a,58+dx,86,1,0); p.F(q(sm([(0,-28),(24,-28),(25,4),(30,14),(44,20),(47,32),(24,36),(0,35),(-3,10)],t=.35)),GOLD,80,bulge=3.6,col2=ORANGE); p.S(q(sm([(-1,-26),(12,-24),(25,-26)],False)),7,AMBER,bulge=2.4); p.S(q(sm([(-2,34),(22,37),(47,32)],False)),6,BROWN); p.S(q(sm([(5,-14),(4,4),(6,16)],False)),[.8,4,.8],WHITE)
    puddle(p,122); 
    for k in(-1,1): p.S(sm([(100+k*62,122),(100+k*70,106),(100+k*66,96)],False),[4,3,1],FOAM)
    text(p,'10',100,152,1.12,7,CREAM,24,NAVY)
@patch(18,'scallop',DEEP,LEAF)
def a18(p):
    for k in(-1,1): p.F(sm([(100+k*42,78),(100+k*72,58),(100+k*78,84),(100+k*68,104),(100+k*42,98)],t=.45),GREEN,-20*k,L=30,bulge=1.8)
    p.F(sm([(84,48),(92,24),(108,24),(116,48)],t=.45),GREEN,80,L=30,bulge=1.6)
    p.F(sm([(100,38),(136,48),(152,82),(138,114),(100,124),(62,114),(48,82),(64,48)],t=.5),LEAF,12,bulge=4.6,col2=GREEN)
    for k in(-1,1):
        p.F(ell(100+k*23,74,17),WHITE,0,bulge=2.4); a=np.linspace(0,TAU*2.4,70); r=1+a*.86; p.S(np.stack([100+k*23+r*np.cos(a*k),74+r*np.sin(a*k)],1),2.7,INK,lift=.4)
    p.S(sm([(76,106),(84,100),(92,107),(100,101),(108,107),(116,100),(124,106)],False),3.4,'#1d5a3a'); p.F(ell(62,96,6,4),AMBER,0,L=30,lift=.3); p.F(ell(138,96,6,4),AMBER,0,L=30,lift=.3)
    puddle(p,130); text(p,'20',100,156,1.06,7,CREAM,25,NAVY)
@patch(19,'scallop','#1a4f8f',AQUA)
def a19(p):
    for k in(-1,1): p.F(sm([(100+k*40,66),(100+k*62,46),(100+k*66,64),(100+k*76,74),(100+k*64,86),(100+k*64,102),(100+k*42,94)],t=.4),AQUA,-15*k,L=30,bulge=1.8,col2=TEAL)
    p.F(ell(100,78,44,42),SKIN,14,bulge=4.6); p.F(sm([(58,66),(66,40),(90,28),(100,40),(114,27),(138,42),(142,66),(124,52),(106,56),(88,50),(72,56)],t=.45),BROWN,75,bulge=3,L=30)
    for k in(-1,1):
        p.F(ell(100+k*16,76,6.6,7.6),WHITE,0,L=30); p.F(ell(100+k*15,77,3.4),INK,0,L=30,lift=.3)
        for i in range(3): p.S(sm([(100+k*(27+i*5.4),84+i*.6),(100+k*(30+i*5.4),93),(100+k*(26+i*5),101-i*1.4)],False),[.8,3.4,.8],CORAL,lift=.4)
    p.S(sm([(86,98),(100,107),(114,98)],False),[1.2,4,1.2],WINE); p.S(sm([(96,86),(100,90),(104,86)],False),[.7,2.2,.7],'#c98757')
    for x,y,r in((44,38,5),(54,26,3.4),(158,40,4)): bub(p,x,y,r)
    puddle(p,130); text(p,'30',100,156,1.06,7,CREAM,25,NAVY)
@patch(20,'soft','#1c2f63',CREAM)
def a20(p):
    night(p,11,14,104,[(62,44,138,126),(130,28,170,66)]); p.F(ell(150,50,12),CREAM,20,bulge=2.6); p.F(sea(122,1.6,70),DEEP,2,col2=INK,bend=.8)
    for x in(80,120): p.F(rr(x,84,23,62,10),FOAM,4,bulge=4.4,L=40)
    for i in range(5):
        for x in(80,120): w=15-i*2.2; p.S(sm([(x-w+(-1)**i*2,130+i*9),(x,131.6+i*9),(x+w+(-1)**i*2,130+i*9)],False),[.8,4.6-i*.5,.8],AQUA,lift=.3)
    p.S(crest(122,1.6,70),2.6,AQUA)
