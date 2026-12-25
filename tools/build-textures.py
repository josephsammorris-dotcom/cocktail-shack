"""Packs Poly Haven surface scans (CC0): <name>_c colour, <name>_n normal, <name>_r (ambient occlusion, roughness, height)."""
import cv2,sys,os,numpy as np
src,out=sys.argv[1],sys.argv[2]
L={'dense_sand':('sand',2048),'playground_sand':('sandfoot',2048),'aerial_beach_01':('ripple',1024),'damp_beach_sand':('sandwet',1024),
 'wood_planks':('planks',1024),'raw_plank_wall':('planksraw',1024),'weathered_planks':('planksgrey',1024),'reed_roof_04':('thatch',1024),
 'bamboo_wall':('bamboo',1024),'bamboo_wall_02':('weave',1024),'palm_tree_bark':('palmbark',1024),'cotton_jersey':('cloth',512)}
for n,(o,s) in L.items():
    g=lambda k:cv2.resize(cv2.imread(f'{src}/{n}/{k}.jpg'),(s,s),interpolation=cv2.INTER_AREA) if os.path.exists(f'{src}/{n}/{k}.jpg') else None
    c=g('diff');nn=g('nor');r=g('rough');d=g('disp');a=g('ao');arm=g('arm')
    if r is None: r=arm[:,:,1:2].repeat(3,2)
    if a is None: a=arm[:,:,2:3].repeat(3,2) if arm is not None else np.full_like(c,255)
    dd=d[:,:,0].astype(np.float32); dd=(dd-np.percentile(dd,.5))/(np.percentile(dd,99.5)-np.percentile(dd,.5)); 
    p=np.dstack([(dd.clip(0,1)*255).astype(np.uint8),r[:,:,0],a[:,:,0]])
    for k,i,q in(('c',c,84),('n',nn,90),('r',p,84)): cv2.imwrite(f'{out}/{o}_{k}.webp',i,[cv2.IMWRITE_WEBP_QUALITY,q])
    print(o,c.reshape(-1,3).mean(0)[::-1].round(),sum(os.path.getsize(f'{out}/{o}_{k}.webp') for k in 'cnr')//1024,'KB')
