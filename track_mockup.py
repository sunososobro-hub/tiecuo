import numpy as np
from PIL import Image,ImageDraw,ImageFilter
SS=3; F=520.
con=np.asarray(Image.open('m_concrete_wall_c.webp').convert('RGB')).astype(float)
gra=np.asarray(Image.open('m_gravel_2048_c.webp').convert('RGB')).astype(float)
def pyr(t):
    L=[t]
    while L[-1].shape[0]>4:
        a=L[-1]; L.append((a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])/4)
    return L
CP,GP=pyr(con),pyr(gra)
def samp(P,X,Z,size,pix):
    n=P[0].shape[0]; lod=np.clip(np.log2(np.maximum(pix*n/size,1e-6)),0,len(P)-1).round().astype(int); out=np.zeros(X.shape+(3,))
    for l,t in enumerate(P):
        m=lod==l
        if m.any():
            k=t.shape[0]; out[m]=t[(Z[m]/size*k).astype(int)%k,(X[m]/size*k).astype(int)%k]
    return out
def rnd(i): return np.modf(np.abs(np.sin(i*12.9898)*43758.5453))[0]
def make(src,out,vp,slope,poly,kind,gain,keep):
    im=Image.open(src).convert('RGB'); w,h=im.size; o=np.asarray(im).astype(float)
    yy,xx=np.mgrid[0:h*SS,0:w*SS]; x=(xx+.5)/SS; y=(yy+.5)/SS
    H=1.505/slope; v=np.maximum(y-vp[1],.5); z=F*H/v; X=(x-vp[0]-vp[2]*v)/v*H; Z=z
    pix=z/F*1.0; pz=z*z/(F*H)
    fade=lambda w_:np.clip(w_/np.maximum(pz,1e-6),0,1)
    a=np.abs(X); g=.7525
    def put(c,m,col,al=1.):
        al=(np.broadcast_to(al,m.shape)*m)[...,None]; c[:]=c*(1-al)+np.asarray(col)*al
    if kind=='slab':
        c=samp(CP,X,Z,2.4,np.maximum(pix,pz*.35))*.80
        put(c,a<.24,c*.55)                                   # 中央排水溝
        put(c,(a>.235)&(a<.262),c*.45)
        s=(Z%5.0); put(c,(s<.05),c*.5,fade(.15))              # 道床分縫
        plinth=np.abs(a-g)<.30; put(c,plinth,samp(CP,X+.7,Z+.9,1.7,np.maximum(pix,pz*.35))*1.04)
        put(c,np.abs(np.abs(a-g)-.305)<.014,c*.42)
        per=.62; u=np.abs((Z%per)-per/2)
    else:
        b=samp(GP,X,Z,1.9,np.maximum(pix,pz*.3)); l=b.mean(-1,keepdims=True); c=(l*.75+b*.25)*np.array([1.03,1.,.96]); c=np.clip((c-105)*1.15+112,10,255)
        per=.62; k=np.floor(Z/per); u=np.abs((Z%per)-per/2)
        sl=(u<.125)&(a<1.25); tone=(.92+.16*rnd(k))[...,None]
        put(c,(u<.155)&(a<1.28),c*.55,fade(.3))
        put(c,sl,samp(CP,X+k*.37,Z,1.3,np.maximum(pix,pz*.35))*tone*1.0,fade(.5)*.95+.0)
    fa=fade(.36)
    put(c,(np.abs(a-g)<.17)&(u<.10),[74,66,60],fa)            # 扣件座
    put(c,(np.abs(np.abs(a-g)-.115)<.025)&(u<.035),[30,27,25],fa)
    rust=np.exp(-((a-g)/.16)**2)*.38; c=c*(1-rust[...,None])+np.array([104,70,48])*rust[...,None]  # 鐵鏽帶
    put(c,np.abs(a-g)<.072,[62,44,34]); put(c,np.abs(a-g)<.036,[196,198,200])
    sh=np.ones((h,w)); L=o.mean(-1)
    M=Image.new('L',(w*SS,h*SS)); ImageDraw.Draw(M).polygon([(px*SS,py*SS) for px,py in poly],fill=255); M=np.asarray(M.resize((w,h),Image.BOX)).astype(float)/255
    c=c.reshape(h,SS,w,SS,3).mean((1,3))
    m=(M>.9); X1=X[::SS,::SS]; rail=(np.abs(np.abs(X1)-g)<.07)
    # 沿用原圖的明暗
    wgt=(m&~rail).astype(float); bl=lambda q:np.asarray(Image.fromarray(q.astype('float32')).filter(ImageFilter.GaussianBlur(14)) if False else 0)
    from scipy.ndimage import gaussian_filter as G
    low=G(np.minimum(L,np.median(L[m])*1.6)*wgt,16)/np.maximum(G(wgt,16),1e-3); low=np.where(m,low,1)
    ref=c[m&~rail].mean(); c=c*(low[...,None]/ref)*gain
    for bx in keep: M[bx[1]:bx[3],bx[0]:bx[2]]=0
    wire=(L<26 if kind=='slab' else np.zeros_like(L,bool)); M[wire]=0
    Image.fromarray(np.clip(o*(1-M[...,None])+c*M[...,None],0,255).astype('uint8')).save(out)
K=[(750,500,818,533)]
make('shipai.png','shipai_after.png',(783,181,.002),.6072,[(397,698),(520,540),(596,440),(742,225),(776,184),(791,184),(880,345),(1032,698)],'slab',1.12,K)
make('zhuwei.png','zhuwei_after.png',(787.5,173,.003),.5926,[(518,698),(598,540),(700,340),(768,200),(778,182),(796,182),(900,327),(1000,470),(1158,698)],'ballast',1.75,K)
