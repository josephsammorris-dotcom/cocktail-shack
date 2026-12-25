"""Turns Poly Haven 8k HDR skies (CC0) into the small files the TV uses.
hi:  the 200 degrees the camera can see, horizon to 50 degrees up, 4096x1024
low: the whole upper half, 1024x256, for lighting and off-screen reflections
Both store c/(c+1) with a 2.2 gamma, so bright clouds and the sun survive in 8 bits."""
import os,sys,json
os.environ['OPENCV_IO_ENABLE_OPENEXR']='1'
import cv2,numpy as np
src,out=sys.argv[1],sys.argv[2]
# name: (file, where the sun should sit relative to the camera's view, degrees; mean brightness wanted)
S={'sunny':('kloofendal_48d_partly_cloudy',-62,1.0),'golden':('kloppenheim_06',20,.8),'cloud':('kloofendal_overcast',30,.9),
   'cool':('farm_field',-30,.75),'storm':('overcast_soil',10,.45),'dusk':('belfast_sunset',14,.5)}
def enc(c): c=np.maximum(c,0);return (255*np.power(c/(1+c),1/2.2)+.5).clip(0,255).astype(np.uint8)
meta={}
for name,(f,az,mean) in S.items():
    im=cv2.imread(f'{src}/{f}_puresky.hdr',cv2.IMREAD_UNCHANGED);H,W=im.shape[:2]
    up=im[:H//2]; sm=cv2.resize(up,(1024,256),interpolation=cv2.INTER_AREA)
    lum=sm@np.array([.0722,.7152,.2126],np.float32); b=cv2.GaussianBlur(lum,(0,0),6 if name in('cloud','cool','storm') else 1.2)
    y,x=np.unravel_index(b.argmax(),b.shape); el=90*(1-(y+.5)/256); shift=(x+.5)/1024*360-180      # azimuth of the sun, 0 = image centre
    w=np.cos(np.radians(90*(1-(np.arange(256)+.5)/256)))[:,None]; med=np.median(lum)
    m=(np.minimum(lum,med*8)*w).sum()/(w.sum()*1024); g=mean/m
    sun=im[:H//2].max(axis=2); 
    roll=int(round((az-shift)/360*W)); im=np.roll(im[:H//2+int(H*2/180)],roll,axis=1)*g
    x0=int(W*(180-100)/360);x1=int(W*(180+100)/360);y0=int(H*(90-50)/180);y1=int(H*(90+1)/180)
    hi=cv2.resize(im[y0:y1,x0:x1],(4096,1024),interpolation=cv2.INTER_AREA)
    lo=cv2.resize(im[:H//2],(1024,256),interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'{out}/{name}.webp',enc(hi),[cv2.IMWRITE_WEBP_QUALITY,97 if name in('sunny','golden','dusk') else 100]);cv2.imwrite(f'{out}/{name}_low.webp',enc(lo),[cv2.IMWRITE_WEBP_QUALITY,95])
    meta[name]=dict(sunAz=az,sunEl=round(float(el),1),peak=round(float(sun.max()*g),1)); print(name,meta[name],os.path.getsize(f'{out}/{name}.webp')//1024,'KB')
json.dump(meta,open(f'{out}/sky.json','w'))
