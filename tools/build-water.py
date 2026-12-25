"""Seamless water detail: waves_n (normal map from a random-phase ocean spectrum, height in alpha) and
foam (red: lacy foam, green: fine bubbles, blue: sunlight caustics)."""
import numpy as np,cv2,sys
out=sys.argv[1];rng=np.random.default_rng(7);N=1024
k=np.fft.fftfreq(N)*N;KX,KY=np.meshgrid(k,k);K=np.hypot(KX,KY);K[0,0]=1
wind=np.array([.35,.94]);d=(KX*wind[0]+KY*wind[1])/K
P=np.where(K>2,np.exp(-(5/K)**2)/K**3.6,0)*(.25+.75*d*d)*np.exp(-(K/260)**2)
h=np.real(np.fft.ifft2(np.sqrt(P)*(rng.normal(size=(N,N))+1j*rng.normal(size=(N,N)))));h/=h.std()
h=h+.25*np.maximum(h,0)**2                                   # sharper crests, flatter troughs
gx=(np.roll(h,-1,1)-np.roll(h,1,1));gy=(np.roll(h,-1,0)-np.roll(h,1,0));s=3.2
n=np.dstack([-gx*s,gy*s,np.ones_like(h)]);n/=np.linalg.norm(n,axis=2,keepdims=True)
H=((h-h.min())/(h.max()-h.min())*255).astype(np.uint8);rgb=((n*.5+.5)*255).astype(np.uint8)
cv2.imwrite(out+'/waves_n.webp',np.dstack([rgb[:,:,::-1],H]),[cv2.IMWRITE_WEBP_QUALITY,92])
def worley(cells,seed,k=2):
    r=np.random.default_rng(seed);pts=(np.stack(np.meshgrid(range(cells),range(cells)),-1)+r.random((cells,cells,2)))/cells;y,x=np.mgrid[0:N,0:N]/N;best=np.full((N,N,k),9.);cx=(x*cells).astype(int);cy=(y*cells).astype(int)
    for i in range(-2,3):
        for j in range(-2,3):
            p=pts[(cy+j)%cells,(cx+i)%cells];dx=np.abs(x-p[:,:,0]);dy=np.abs(y-p[:,:,1]);dx=np.minimum(dx,1-dx);dy=np.minimum(dy,1-dy);D=np.hypot(dx,dy)*cells
            best=np.sort(np.dstack([best,D]),axis=2)[:,:,:k]
    return best
def warp(img,a,seed):
    r=np.random.default_rng(seed);f=lambda:np.real(np.fft.ifft2(np.where((K>1)&(K<14),1/K**1.6,0)*np.exp(2j*np.pi*r.random((N,N)))));u,v=f(),f();u/=u.std();v/=v.std();y,x=np.mgrid[0:N,0:N].astype(np.float32)
    return cv2.remap(np.tile(img,(3,3)).astype(np.float32),((x+u*a)%N+N).astype(np.float32),((y+v*a)%N+N).astype(np.float32),cv2.INTER_LINEAR)
a=worley(9,1);b=worley(23,2);c=worley(60,3)
lace=np.clip(1-(a[:,:,1]-a[:,:,0])*4.2,0,1)*.9+np.clip(1-(b[:,:,1]-b[:,:,0])*3.4,0,1)*.6;lace=warp(np.clip(lace,0,1),16,4)
bub=warp(np.clip(1-(c[:,:,1]-c[:,:,0])*2.6,0,1)*.7+np.clip(.6-c[:,:,0],0,1)*.6,6,5)
q=worley(7,6);cau=warp(np.clip(1-(q[:,:,1]-q[:,:,0])*2.4,0,1)**3,26,7)
cv2.imwrite(out+'/foam.webp',(np.clip(np.dstack([cau,bub,lace]),0,1)*255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,88])
