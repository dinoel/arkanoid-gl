"""Кадры взрывов для js/blast.js: считает огонь и дым в объёме, снимает их и складывает в одну картинку.

    pip install numpy scipy numba pillow opencv-python-headless
    python3 tools/blast.py art/blast.webp <папка для черновиков> [сетка, 1 — чистовая, 0.4 — проба за минуту]

Чистовик считается минут пятнадцать на четырёх ядрах. Посчитанное остаётся в папке черновиков: если там уже всё есть,
заново собирается только картинка.

Как это сделано. Газ — кубическая сетка: в каждой ячейке скорость, горючее, копоть и жар. За шаг всё переносится потоком
(back, correct), горючее сгорает, грея и раздувая газ, жар тянет вверх, мелкие завитки подкручиваются (confine), а лишнее
давление убирается точно, через преобразование Фурье (Project). Потом сквозь объём проходит луч за лучом (march): копоть
заслоняет, раскалённое светится, а сверху-слева светит лампа — та же, что на кирпичах. Снимок — четыре серые картинки:
огонь, непрозрачность, свет на дыму и сдвиг к следующему кадру. Цвет даёт уже шейдер игры, поэтому из одного расчёта
выходит и огонь, и пыль цвета кирпича.
"""
import os, sys, time
from concurrent.futures import ProcessPoolExecutor
os.environ.setdefault('NUMBA_NUM_THREADS', '2') # по два взрыва сразу
import cv2, numpy as np, scipy.fft as sf
from numba import njit, prange
from PIL import Image
F = np.float32

@njit(parallel=True, fastmath=True, cache=True)
def back(Q, U, dt, out):
    """Значения Q там, откуда пришёл газ (dt < 0 — куда уйдёт). Сетка замкнута по кругу; U — ячеек в секунду."""
    nz, ny, nx, C = Q.shape
    for z in prange(nz):
        for y in range(ny):
            for x in range(nx):
                # середина пути, потом весь путь
                px = x - 0.5*dt*U[z,y,x,0]; py = y - 0.5*dt*U[z,y,x,1]; pz = z - 0.5*dt*U[z,y,x,2]
                ix = int(np.floor(px)); iy = int(np.floor(py)); iz = int(np.floor(pz))
                fx = px-ix; fy = py-iy; fz = pz-iz
                x0 = ix % nx; x1 = (ix+1) % nx; y0 = iy % ny; y1 = (iy+1) % ny; z0 = iz % nz; z1 = (iz+1) % nz
                a = 0.0; b = 0.0; c = 0.0
                for k in range(8):
                    zz = z1 if k & 4 else z0; yy = y1 if k & 2 else y0; xx = x1 if k & 1 else x0
                    w = (fz if k & 4 else 1-fz)*(fy if k & 2 else 1-fy)*(fx if k & 1 else 1-fx)
                    a += w*U[zz,yy,xx,0]; b += w*U[zz,yy,xx,1]; c += w*U[zz,yy,xx,2]
                px = x - dt*a; py = y - dt*b; pz = z - dt*c
                ix = int(np.floor(px)); iy = int(np.floor(py)); iz = int(np.floor(pz))
                fx = px-ix; fy = py-iy; fz = pz-iz
                x0 = ix % nx; x1 = (ix+1) % nx; y0 = iy % ny; y1 = (iy+1) % ny; z0 = iz % nz; z1 = (iz+1) % nz
                for i in range(C): out[z,y,x,i] = 0
                for k in range(8):
                    zz = z1 if k & 4 else z0; yy = y1 if k & 2 else y0; xx = x1 if k & 1 else x0
                    w = (fz if k & 4 else 1-fz)*(fy if k & 2 else 1-fy)*(fx if k & 1 else 1-fx)
                    for i in range(C): out[z,y,x,i] += w*Q[zz,yy,xx,i]

@njit(parallel=True, fastmath=True, cache=True)
def correct(Q, A, B, U, dt, out):
    """Поправка Мак-Кормака: A — перенесённое, B — перенесённое обратно; не выходя за соседние значения."""
    nz, ny, nx, C = Q.shape
    for z in prange(nz):
        for y in range(ny):
            for x in range(nx):
                px = x - dt*U[z,y,x,0]; py = y - dt*U[z,y,x,1]; pz = z - dt*U[z,y,x,2]
                ix = int(np.floor(px)); iy = int(np.floor(py)); iz = int(np.floor(pz))
                for i in range(C):
                    lo = 1e9; hi = -1e9
                    for k in range(8):
                        q = Q[(iz+(k>>2)) % nz, (iy+((k>>1)&1)) % ny, (ix+(k&1)) % nx, i]
                        if q < lo: lo = q
                        if q > hi: hi = q
                    v = A[z,y,x,i] + 0.5*(Q[z,y,x,i] - B[z,y,x,i])
                    out[z,y,x,i] = lo if v < lo else hi if v > hi else v

@njit(parallel=True, fastmath=True, cache=True)
def curl(U, W, M):
    nz, ny, nx, _ = U.shape
    for z in prange(nz):
        zp=(z+1)%nz; zm=z-1
        for y in range(ny):
            yp=(y+1)%ny; ym=y-1
            for x in range(nx):
                xp=(x+1)%nx; xm=x-1
                a=.5*((U[z,yp,x,2]-U[z,ym,x,2])-(U[zp,y,x,1]-U[zm,y,x,1]))
                b=.5*((U[zp,y,x,0]-U[zm,y,x,0])-(U[z,y,xp,2]-U[z,y,xm,2]))
                c=.5*((U[z,y,xp,1]-U[z,y,xm,1])-(U[z,yp,x,0]-U[z,ym,x,0]))
                W[z,y,x,0]=a; W[z,y,x,1]=b; W[z,y,x,2]=c; M[z,y,x]=np.sqrt(a*a+b*b+c*c)

@njit(parallel=True, fastmath=True, cache=True)
def confine(U, W, M, S, eps, dt):
    """Подкручивает вихри там, где есть дым: сетка съедает мелкие завитки, это их возвращает."""
    nz, ny, nx, _ = U.shape
    for z in prange(nz):
        zp=(z+1)%nz; zm=z-1
        for y in range(ny):
            yp=(y+1)%ny; ym=y-1
            for x in range(nx):
                xp=(x+1)%nx; xm=x-1
                gx=M[z,y,xp]-M[z,y,xm]; gy=M[z,yp,x]-M[z,ym,x]; gz=M[zp,y,x]-M[zm,y,x]
                l=np.sqrt(gx*gx+gy*gy+gz*gz)+1e-4
                e=eps*dt*min(1.0, 3*S[z,y,x,1]+3*S[z,y,x,0])/l
                a,b,c=W[z,y,x,0],W[z,y,x,1],W[z,y,x,2]
                U[z,y,x,0]+=e*(gy*c-gz*b); U[z,y,x,1]+=e*(gz*a-gx*c); U[z,y,x,2]+=e*(gx*b-gy*a)

class Project:
    """∇·u = D: всё, что сверх этого, — давление, и его убираем (быстрое преобразование Фурье, точно)."""
    def __init__(s, n):
        k=[np.fft.fftfreq(n)*2*np.pi]*2+[np.fft.rfftfreq(n)*2*np.pi]
        s.kz,s.ky,s.kx=[q.astype(F) for q in np.meshgrid(*k,indexing='ij',sparse=True)]
        k2=s.kx**2+s.ky**2+s.kz**2; k2[0,0,0]=1; s.k2=k2; s.n=n
        s.cut=np.exp(-(np.sqrt(k2)/(np.pi*0.72))**8).astype(F)
    def __call__(s,U,D):
        f=lambda q: sf.rfftn(q,workers=4)
        a,b,c=f(U[...,0]),f(U[...,1]),f(U[...,2])
        p=(s.kx*a+s.ky*b+s.kz*c+1j*f(D))/s.k2; p[0,0,0]=0
        a=(a-s.kx*p)*s.cut; b=(b-s.ky*p)*s.cut; c=(c-s.kz*p)*s.cut
        sh=(s.n,)*3
        for i,q in enumerate((a,b,c)): U[...,i]=sf.irfftn(q,sh,workers=4)

def noise(n, lo, hi, slope, rng):
    """Случайное поле с масштабами от n/lo до n/hi ячеек, среднее 0, разброс 1."""
    w=sf.rfftn(rng.normal(size=(n,n,n)).astype(F),workers=4)
    k=[np.fft.fftfreq(n)*n]*2+[np.fft.rfftfreq(n)*n]; z,y,x=np.meshgrid(*k,indexing='ij',sparse=True)
    r=np.sqrt(x*x+y*y+z*z); r[0,0,0]=1
    w*=(r**slope*np.exp(-(lo/r)**4-(r/hi)**4)).astype(F); w[0,0,0]=0
    q=sf.irfftn(w,(n,)*3,workers=4); return (q/q.std()).astype(F)

def solenoidal(n, lo, hi, slope, rng, P):
    U=np.stack([noise(n,lo,hi,slope,rng) for _ in range(3)],-1); P(U,np.zeros((n,)*3,F)); return U/U.std()

@njit(parallel=True, fastmath=True, cache=True)
def shade(D, sig, lx, ly, lz, out):
    """Сколько света доходит до каждой ячейки: идём слоями сверху вниз, (lx, ly, lz) — направление на свет."""
    nz, ny, nx = D.shape
    ox=lx/ly; oz=lz/ly
    out[:,ny-1,:]=1
    for y in range(ny-2,-1,-1):
        for z in prange(nz):
            pz=z+oz; iz=int(np.floor(pz)); fz=pz-iz
            for x in range(nx):
                px=x+ox; ix=int(np.floor(px)); fx=px-ix
                s=0.0
                for k in range(4):
                    zz=iz+(k>>1); xx=ix+(k&1); w=(fz if k&2 else 1-fz)*(fx if k&1 else 1-fx)
                    if zz<0 or zz>=nz or xx<0 or xx>=nx: s+=w
                    else: s+=w*out[zz,y+1,xx]*np.exp(-sig*D[zz,y+1,xx])
                out[z,y,x]=s

@njit(parallel=True, fastmath=True, cache=True)
def march(D, E, L, U, sig, out):
    """Луч спереди назад: 0 — огонь, 1 — непрозрачность, 2 — свет на дыму, 3,4 — скорость видимого."""
    nz, ny, nx = D.shape
    for y in prange(ny):
        for x in range(nx):
            tr=1.0; f=0.0; l=0.0; u=0.0; v=0.0; ws=1e-6
            for z in range(nz-1,-1,-1):
                d=D[z,y,x]
                if d<1e-4: continue
                a=1-np.exp(-sig*d); w=tr*a
                f+=w*E[z,y,x]; l+=w*L[z,y,x]; u+=w*U[z,y,x,0]; v+=w*U[z,y,x,1]; ws+=w; tr*=1-a
                if tr<0.003: break
            out[y,x,0]=f; out[y,x,1]=1-tr; out[y,x,2]=l/ws; out[y,x,3]=u/ws; out[y,x,4]=v/ws

def blur3(q, s, P):
    k=[np.fft.fftfreq(q.shape[0])*2*np.pi]*2+[np.fft.rfftfreq(q.shape[0])*2*np.pi]; z,y,x=np.meshgrid(*k,indexing='ij',sparse=True)
    return sf.irfftn(sf.rfftn(q,workers=4)*np.exp(-.5*s*s*(x*x+y*y+z*z)).astype(F),q.shape,workers=4).astype(F)

def run(c, out):
    n=c['n']; print(out, flush=True); rng=np.random.default_rng(c['seed']); P=Project(n)
    g=((np.arange(n)+.5)/n-.5).astype(F); z,y,x=np.meshgrid(g,g-c['y0'],g,indexing='ij',sparse=True)
    r=np.sqrt(x*x+y*y+z*z)
    # форма заряда: d — расстояние до него, e — куда толкает. Шар; бублик радиуса ring, лежащий в плоскости экрана; столб высотой tall
    R0,tall=c.get('ring',0),c.get('tall',1); flat=np.sqrt(x*x+y*y)+1e-3
    d0=np.sqrt((flat-R0)**2+z*z) if R0 else np.sqrt(x*x+(y/tall)**2+z*z)
    e=[x/flat*np.ones_like(r),y/flat*np.ones_like(r),.35*z/(d0+.02)] if R0 else [q/(r+.02) for q in (x,y,z)]
    # заряд: комок с выступами во все стороны; Q: горючее, копоть, жар
    lob=np.zeros((n,)*3,F)
    dirs=rng.normal(size=(c['lobes'],3)); dirs/=np.linalg.norm(dirs,axis=1)[:,None]; amp=rng.uniform(.3,1,c['lobes'])
    for (a,b,d),m in zip(dirs,amp): lob=np.maximum(lob, m*np.clip((x*a+y*b+z*d)/(r+1e-3),0,1)**c['sharp'])
    n1=noise(n,2,n/6,-2.2,rng); rad=c['r0']*(1+c['lobe']*lob+c['rough']*n1)
    fu=np.clip((rad-d0)/(c['r0']*.35),0,1)*np.clip(1+c['mot']*noise(n,4,n/4,-1.2,rng),.1,2)
    Q=np.zeros((n,n,n,3),F); Q[...,0]=fu; Q[...,1]=fu*c['soot0']; Q[...,2]=fu*np.clip(c['heat0']*(1+c['mot']*noise(n,5,n/4,-1.2,rng)),.05,1.5)
    U=np.zeros((n,n,n,3),F)
    turb=solenoidal(n,3,n/5,-1.6,rng,P)
    push=c['push']*n*np.exp(-(d0/(c['r0']*2.2))**2)*(0.4+1.1*lob+.25*n1)
    for i in range(3): U[...,i]=push*e[i]+c['turb0']*n*turb[...,i]*np.exp(-(d0/(c['r0']*3))**2)
    if c.get('jet'): U[...,1]+=c['jet']*n*np.exp(-((x*x+z*z)/(c['r0']*1.1)**2+(y/(c['r0']*3*tall))**2))*(1+.4*n1)
    P(U,np.zeros((n,)*3,F))
    # летящие искры: spray штук, каждая тянет за собой горящий хвост; почти все — в плоскости экрана, чтобы были видны
    K=c.get('spray',0); an=(np.arange(K)+rng.uniform(-.32,.32,K))*2*np.pi/max(K,1); far=rng.uniform(.62,1,K)*c.get('reach',.4); live=rng.uniform(.55,1,K)*c.get('spark',.4)
    dive=rng.uniform(-.5,.5,K); w0=c.get('bead',.013)
    def spray(t,dt):
        for a,f,l,dz in zip(an,far,live,dive):
            if t>l: continue
            tau=.13; q=1-np.exp(-t/tau); v=f*np.exp(-t/tau)/tau; h=np.sqrt(1-dz*dz)
            p=np.array([dz*f*q, np.sin(a)*h*f*q-.55*t*t, np.cos(a)*h*f*q]); s_=w0*(1.15-.6*t/l)*n
            at=(p+[0,c['y0'],0]+.5)*n-.5; o=int(np.ceil(3*s_)); i0=np.floor(at).astype(int)-o
            if (i0<1).any() or (i0+2*o+2>n-1).any(): continue
            sl=tuple(slice(k,k+2*o+2) for k in i0); ax=[np.arange(k,k+2*o+2)-m for k,m in zip(i0,at)]
            g_=np.exp(-.5*(ax[0][:,None,None]**2+ax[1][None,:,None]**2+ax[2][None,None,:]**2)/s_**2).astype(F)
            Q[sl+(0,)]=np.maximum(Q[sl+(0,)],.55*g_); Q[sl+(2,)]=np.maximum(Q[sl+(2,)],1.15*g_)
            for i,u in enumerate((np.cos(a)*h*v,np.sin(a)*h*v-1.1*t,dz*v)): U[sl+(i,)]+=.35*g_*(u*n*.5-U[sl+(i,)])
    A=np.empty_like(Q);B=np.empty_like(Q);C=np.empty_like(Q);UA=np.empty_like(U);UB=np.empty_like(U);UC=np.empty_like(U);W=np.empty_like(U);M=np.empty((n,)*3,F)
    N=c['frames']; T=c['T']; ts=T*(np.arange(N)/(N-1))**c['pow']; ts[0]=.004; fr=np.zeros((N,n,n,5),F); t=0.; i=0; t0=time.time(); steps=0
    edge=np.clip((.5-np.maximum(np.maximum(abs(x),abs(y+c['y0'])),abs(z)))/.06,0,1).astype(F)
    while i<N:
        vm=max(float(np.abs(U[::2,::2,::2]).max()),1.)
        dt=min(2/vm, 1/90, max(ts[i]-t,1e-5)) if ts[i]>t+1e-6 else 0
        if dt>0:
            if K: spray(t,dt)
            back(Q,U,dt,A); back(A,U,-dt,B); correct(Q,A,B,U,dt,C)
            back(U,U,dt,UA); back(UA,U,-dt,UB); correct(U,UA,UB,U,dt,UC)
            Q,C=C,Q; U,UC=UC,U
            burn=Q[...,0]*(1-np.exp(-dt*c['burn'])); Q[...,0]-=burn
            Q[...,2]=np.minimum(Q[...,2]+burn*c['heat'],1.25); Q[...,1]+=burn*c['soot']
            D=burn*(c['gas']/dt)
            h=Q[...,2]; h*=np.exp(-dt*c['cool']); h-=dt*c['rad']*h**3; np.maximum(h,0,out=h); Q[Q<1e-6]=0 # совсем малые числа процессор считает в десятки раз дольше
            Q[...,1]*=np.exp(-dt*c['fade'])*(1-(1-edge)*min(1,dt*30)); Q[...,2]*=1-(1-edge)*min(1,dt*30)
            U[...,1]+=dt*n*(c['lift']*h-c['weight']*Q[...,1])
            curl(U,W,M); confine(U,W,M,Q,c['eps'],dt)
            U+=dt*c['stir']*n*turb*np.minimum(1,Q[...,1]*2+Q[...,0])[...,None]*np.exp(-t/.25)
            U*=np.exp(-dt*c['drag'])*edge[...,None]
            P(U,D); t+=dt; steps+=1
        if t>=ts[i]-1e-6:
            q=Q; d=(q[...,1]+q[...,0]*.5).astype(F); s=c['sig']*128/n
            em=(np.clip(q[...,2],0,None)**3).astype(F)
            glow=blur3((em*d),n*.018,P)*.5+blur3((em*d),n*.05,P)*.8
            L=np.empty((n,)*3,F); shade(d,s*.5,-.45,.89,.9,L)
            sky=np.empty((n,)*3,F); shade(blur3(d,n*.012,P),s*.35,0.,1.,.15,sky)
            march(d,em+glow,(.78*L+.22*sky).astype(F),U,s,fr[i])
            fr[i,...,3:]/=n
            if i%6==5: print(f'{out}: кадр {i+1} из {N}, {time.time()-t0:.0f} с', flush=True)
            i+=1
    np.savez(out,fr=fr[:,::-1].astype(np.float16),ts=ts) # строка 0 — верх

# seed — какой именно взрыв; T — длительность, с; pow — насколько кадры чаще в начале; r0, lobes, sharp, lobe, rough — заряд и
# его выступы; mot — пестрота; push — толчок; gas, heat, soot, burn — что даёт горение и как быстро; cool, rad — остывание;
# lift, weight — жар вверх, копоть вниз; drag — трение; stir, turb0, eps — завихрения; fade — как тает дым; sig — его плотность
# Форма: ring — заряд бубликом такого радиуса, jet и tall — столбом вверх, spray — сколько летит искр с хвостами (reach — докуда
# долетают, spark — сколько горят, bead — их толщина). y0 — где центр взрыва: 0 — середина кадра, минус — ниже
FIRE=dict(n=176, frames=28, T=1.1, pow=1.7, y0=-.04, r0=.062, heat0=1., heat=2.2, soot0=.3, fade=4.2, cool=.7, weight=.35, eps=18)
DUST=dict(n=128, frames=16, T=.6, pow=1.5, y0=0, heat0=.8, heat=.6, soot0=1., soot=0., fade=5, cool=3, rad=4, lift=.3, weight=.5, eps=14, push=9, sig=.3, burn=30)
SHAPE=dict(FIRE, n=160, frames=20, heat=2.2, soot=1.1, rad=2.2, sig=.4, burn=34, mot=.65, rough=.35, turb0=1.2, stir=9, drag=5) # другие формы
SHOTS=dict(
    fire=dict(FIRE, seed=21, lobes=44, sharp=22, lobe=1.5, rough=.35, gas=2.6, lift=2.2, soot=1.1, rad=2.2, push=5, drag=5, sig=.4, burn=34, mot=.65, turb0=1.2, stir=9),
    star=dict(SHAPE, seed=5, lobes=40, sharp=22, lobe=.9, push=3, r0=.036, lift=.8, gas=1.6, spray=15, reach=.46, spark=.6, bead=.0145, turb0=.6, stir=3, soot=.8),
    ring=dict(SHAPE, seed=45, T=1., ring=.13, r0=.03, lobes=60, sharp=12, lobe=.5, rough=.14, mot=.4, push=8, drag=4, lift=.4, gas=1.7, turb0=.9, stir=7),
    column=dict(SHAPE, seed=8, y0=-.34, r0=.06, tall=1.3, jet=6, lobes=24, sharp=12, lobe=.8, push=2.5, drag=3.4, lift=2.3, gas=2.1),
    dust1=dict(DUST, seed=3, r0=.09, lobes=70, sharp=40, lobe=1.6, rough=.35, gas=.6, drag=7, mot=.6, turb0=1.2, stir=6),
    dust2=dict(DUST, seed=14, r0=.085, lobes=60, sharp=34, lobe=1.8, rough=.4, gas=.9, drag=7.5, mot=.7, turb0=1.5, stir=7))

# ---------- Картинка ----------
# Слева сверху огонь, справа дым (клетки 8 × 12 по 256; последний ряд — пыль, по 4 кадра в клетке), под ними лентами свет на
# дыму (клетки 128) и сдвиг к следующему кадру по x и по y (клетки 64). Обратно раскладывает FS_PACK в js/blast.js.
C=256; K=.12 # K — наибольший сдвиг за кадр, доля кадра
def fill(v,w,s):
    """Продолжает значения v за край дыма (w — где он есть), чтобы при сжатии и сглаживании туда не лез чёрный цвет."""
    k=s; acc=v*w; aw=w
    res=np.where(w>.35,v,0); have=(w>.35).astype(np.float32)
    for i in range(6):
        b=cv2.GaussianBlur(acc,(0,0),k); bw=cv2.GaussianBlur(aw,(0,0),k); e=b/np.maximum(bw,1e-6); m=(bw>1e-3)
        res=np.where((have<.5)&m,e,res); have=np.maximum(have,m); k*=2
    mean=(v*w).sum()/max(w.sum(),1e-6)
    return np.where(have>.5,res,mean)
def put(npz,cells):
    d=np.load(npz); fr=d['fr'].astype(np.float32); ts=d['ts']; N=len(fr); n=fr.shape[1]
    edge=np.minimum(np.minimum(*np.meshgrid(np.arange(n),np.arange(n))),np.minimum(*np.meshgrid(n-1-np.arange(n),n-1-np.arange(n))))/n
    edge=np.clip(edge/.07,0,1); edge=(edge*edge*(3-2*edge)).astype(np.float32)
    for i in range(N):
        f,a,l,u,v=[fr[i,...,j] for j in range(5)]
        dt=(ts[i+1]-ts[i]) if i<N-1 else 0
        life=min(1,(N-1-i)/5) # к последнему кадру всё растаяло
        f=np.sqrt(np.clip(f*edge/4,0,1)); a=a*edge*life
        ff=lambda x,s: cv2.resize(x,(s,s),interpolation=cv2.INTER_AREA if s<n else cv2.INTER_CUBIC)
        X,Y,S=cells[i]
        fire[Y:Y+S,X:X+S]=np.clip(ff(f,S),0,1); smoke[Y:Y+S,X:X+S]=np.clip(ff(a,S),0,1)
        w=np.clip(a*2,0,1); h=S//2; light[Y//2:Y//2+h,X//2:X//2+h]=np.clip(ff(cv2.GaussianBlur(fill(l,w,2),(0,0),.6),h),0,1)
        h=S//4; m=np.dstack([ff(cv2.GaussianBlur(fill(q_,w,4),(0,0),n/90),h) for q_ in (u*dt,-v*dt)])
        mv[Y//4:Y//4+h,X//4:X//4+h]=m
def strip(a,c,per): # клетки 8 × 12 подряд, по per в ряд
    r=[a[i//8*c:i//8*c+c,i%8*c:i%8*c+c] for i in range(96)]; r+=[np.full_like(r[0],.5)]*(-96%per)
    return np.vstack([np.hstack(r[k:k+per]) for k in range(0,len(r),per)])

if __name__=='__main__':
    OUT, DIR = sys.argv[1:3]; scale=float(sys.argv[3]) if len(sys.argv)>3 else 1
    os.makedirs(DIR, exist_ok=True); path=lambda k: os.path.join(DIR, f'{k}.npz')
    size=lambda n: n if scale==1 else sf.next_fast_len(int(n*scale), real=True) # другая сетка — другой рисунок вихрей
    with ProcessPoolExecutor(2) as pool:
        for j in [pool.submit(run, dict(c, n=size(c['n'])), path(k)) for k,c in SHOTS.items() if not os.path.exists(path(k))]: j.result()
    fire=np.zeros((12*C,8*C),F); smoke=np.zeros_like(fire); light=np.zeros((6*C,4*C),F); mv=np.zeros((3*C,2*C,2),F)
    h=C//2; cells=[(i%8*C,i//8*C,C) for i in range(88)]+[(i%16*h,11*C+i//16*h,h) for i in range(32)]
    for k,c in SHOTS.items(): put(path(k),cells[:c['frames']]); cells=cells[c['frames']:] # подряд; те же номера — в js/blast.js
    m=np.clip(.5+mv/(2*K),0,1)
    im=np.vstack([np.hstack([fire,smoke]),strip(light,C//2,32),strip(m[...,0],C//4,64),strip(m[...,1],C//4,64)])
    Image.fromarray((im*255+.5).astype(np.uint8)).convert('RGB').save(OUT,quality=82,method=6)
    print(OUT,os.path.getsize(OUT)//1024,'КБ')
