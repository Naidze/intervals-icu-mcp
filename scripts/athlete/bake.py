# Bakes one athlete: body, clothes, shoes, hair, eyes -> one binary + JSON header. Scene axes: x forward, y up, z to the figure's right; cm.
import sys,json,gzip,struct,numpy as np
from pk import pack
MP='/tmp/pkgs/anny/anny/data/mpfb2/targets/'
woman=sys.argv[1]=='woman'
meta,B=pack('base.pack')
base=B['positions'].reshape(-1,3).astype(np.float64).copy()
def target(name,k):
    if not k: return
    for l in gzip.open(MP+name+'.target.gz','rt'):
        if l.startswith('#') or not l.strip(): continue
        i,x,y,z=l.split(); base[int(i)]+=k*np.array([float(x),float(y),float(z)])
g='female' if woman else 'male'
target(f'macrodetails/caucasian-{g}-young',1)
mus=0.55 if woman else 0.72
for m,k in (('average',1-mus),('max',mus)):
    for w,q in (('average',0.82 if woman else 0.8),('min',0.18 if woman else 0.2)):
        target(f'macrodetails/universal-{g}-young-{m}muscle-{w}weight',k*q)
        target(f'macrodetails/proportions/{g}-young-{m}muscle-{w}weight-idealproportions',k*q*(0.75 if not woman else 0.7))
conv=lambda p:np.stack([p[:,2],p[:,1],-p[:,0]],1)*10
P=conv(base)
joint=lambda n:P[meta['joints'][n]].mean(0)
print('bone head names',list(meta['bones'][0].items()))
# ---- skeleton: only what moves ----
bones={b['name']:b for b in meta['bones']}
keep=['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','neck03','head']
for s in 'RL':
    keep+=[f'{b}.{s}' for b in ['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']+[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)]+['pelvis','upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toe2-1']]
def mapto(n):
    s=n[-2:] if n[-2:] in('.L','.R') else ''
    if n.startswith('toe'): return 'toe2-1'+s
    while n not in keep: n=bones[n]['parent']
    return n
bi={n:i for i,n in enumerate(keep)}
names=[b['name'] for b in meta['bones']]
remap=np.array([bi[mapto(n)] for n in names])
NV=len(P); W=np.zeros((NV,len(keep)))
o=B['wOff']
for v in range(NV):
    for q in range(o[v],o[v+1]): W[v,remap[B['wBone'][q]]]+=B['wVal'][q]
W/=np.maximum(W.sum(1,keepdims=True),1e-9)
skel=[dict(n=n,p=keep.index(mapto(bones[n]['parent'])) if bones[n]['parent'] else -1,h=joint(bones[n]['head']).tolist(),t=joint(bones[n]['tail']).tolist()) for n in keep]
S={b['n']:(np.array(b['h']),np.array(b['t'])) for b in skel}
# ---- faces ----
F=B['faceVerts'].reshape(-1,4).astype(int); FU=B['faceUVs'].reshape(-1,4).astype(int); UV=B['uvs'].reshape(-1,2)
nrm=lambda a:a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
def normals(P,F):
    n=np.cross(P[F[:,2]]-P[F[:,0]],P[F[:,3]]-P[F[:,1]]) if F.shape[1]==4 else np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])
    N=np.zeros_like(P)
    for c in range(F.shape[1]): np.add.at(N,F[:,c],n)
    return nrm(N)
N=normals(P,F)
used=np.unique(F); print('faces',len(F),'verts',len(used),'height',P[used,1].max()-P[used,1].min())
nb=[set() for _ in range(NV)]
for f in F:
    for a in range(4): nb[f[a]].add(f[(a+1)%4]); nb[f[a]].add(f[(a+3)%4])
def smooth(X,mask,it,l=0.5):
    X=X.copy(); idx=[v for v in used if mask[v] and nb[v]]
    K=max(len(nb[v]) for v in idx); T=np.array([list(nb[v])+[v]*(K-len(nb[v])) for v in idx]); C=np.array([len(nb[v]) for v in idx])[:,None]; idx=np.array(idx)
    for _ in range(it):
        s=(X[T].sum(1)-X[idx]*(K-C))/C; X[idx]+=l*(s-X[idx])
    return X
# ---- where things are on the body ----
dom=np.array([keep[i] for i in W.argmax(1)])
seg=lambda a,b:(S[a][0],S[b][0])
def along(p,a,b): d=b-a; L=np.linalg.norm(d); return (p-a)@(d/L),L
side=np.where(P[:,2]>=0,'R','L')
armW=sum(W[:,bi[f'{b}.{s}']] for s in 'RL' for b in ['upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']+[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)])
legW=sum(W[:,bi[f'{b}.{s}']] for s in 'RL' for b in ['upperleg01','upperleg02','lowerleg01','lowerleg02','foot'])
headW=sum(W[:,bi[b]] for b in ['neck01','neck02','neck03','head'])
hipY=S['upperleg01.R'][0][1]; kneeY=S['lowerleg01.R'][0][1]; neckY=S['neck01'][0]; shY=S['upperarm01.R'][0]
print('hipY',hipY,'kneeY',kneeY,'neck',neckY,'shoulder',shY,'elbow',S['lowerarm01.R'][0],'wrist',S['wrist.R'][0])
tArm=np.zeros(NV)
for s in 'RL':
    a,b=seg('upperarm01.'+s,'lowerarm01.'+s); t,L=along(P,a,b); m=(side==s); tArm[m]=(t/L)[m]
crotch=hipY-9
waist=hipY+13.5
# ---- muscles: a picture on the skin's own UV map: which muscle, and how strong (edge, fibres) ----
from PIL import Image
MUS=['quads','hams','glutes','adductors','flexors','calves','shins','biceps','triceps','forearms','shoulders','lats','traps','lowerback','chest','obliques','abs']
SZ=1024
def raster():
    A=np.full((SZ,SZ),-1,int); BC=np.zeros((SZ,SZ,3)); TV=[]; k=0
    fm=(F.max(1)<13380)
    for f,u in zip(F[fm],FU[fm]):
        for t in ((0,1,2),(0,2,3)):
            q=UV[u[list(t)]]*SZ; q[:,1]=SZ-q[:,1]; TV.append(f[list(t)])
            x0,y0=np.floor(q.min(0)-1).astype(int); x1,y1=np.ceil(q.max(0)+1).astype(int); x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,SZ-1),min(y1,SZ-1)
            X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); px=X+.5; py=Y+.5
            d=(q[1,1]-q[2,1])*(q[0,0]-q[2,0])+(q[2,0]-q[1,0])*(q[0,1]-q[2,1])
            if abs(d)>1e-9:
                l0=((q[1,1]-q[2,1])*(px-q[2,0])+(q[2,0]-q[1,0])*(py-q[2,1]))/d; l1=((q[2,1]-q[0,1])*(px-q[2,0])+(q[0,0]-q[2,0])*(py-q[2,1]))/d; l2=1-l0-l1
                m=(l0>-.02)&(l1>-.02)&(l2>-.02); A[Y[m],X[m]]=k; BC[Y[m],X[m]]=np.stack([l0,l1,l2],-1)[m]
            k+=1
    ys,xs=np.nonzero(A>=0); return ys,xs,np.array(TV)[A[ys,xs]],BC[ys,xs]
ys,xs,TV,BC=raster()
ip=lambda a:(a[TV]*(BC if a.ndim==1 else BC[:,:,None])).sum(1)
p=ip(P); nn=ip(N); sd=np.where(p[:,2]>=0,'R','L'); aw=ip(armW); lw=ip(legW); hw=ip(headW)
def vn(a,b):   # smooth noise on two coordinates
    ia,ib=np.floor(a).astype(int),np.floor(b).astype(int); fa,fb=a-ia,b-ib; fa=fa*fa*(3-2*fa); fb=fb*fb*(3-2*fb)
    h=lambda x,y:(np.sin(x*127.1+y*311.7)*43758.5453)%1
    return (h(ia,ib)*(1-fa)+h(ia+1,ib)*fa)*(1-fb)+(h(ia,ib+1)*(1-fa)+h(ia+1,ib+1)*fa)*fb
best=np.zeros(len(p)); second=np.zeros(len(p)); shade=np.zeros(len(p)); who=np.zeros(len(p),int)
def put(m,r,across,length,where=True):
    # r: 0 in the middle, 1 at the edge. Fibres run along `length`.
    fib=vn(across*2.4,length*.07)*.65+vn(across*5+9,length*.12)*.35
    r=r*(1+.10*(vn(across*.55+3,length*.22+5)-.5))
    v=np.clip(1.25-r,0,1.25)*where
    global best,who,second,shade
    u=v>best; second=np.where(u,best,np.maximum(second,v)); shade=np.where(u,fib,shade); best=np.where(u,v,best); who=np.where(u,MUS.index(m),who)
def polar(a,b,out,fwd=np.array([1.,0,0])):
    L=np.linalg.norm(b-a); d=(b-a)/L; q=p-a; t=q@d/L; f=fwd-d*(fwd@d); f/=np.linalg.norm(f); s=np.cross(d,f); s=s if s@out>0 else -s
    return t,np.degrees(np.arctan2(q@s,-(q@f)))%360,L   # 0 back, 90 outside, 180 front, 270 inside
def lobe(m,t,th,L,t0,t1,c0,c1,w,where,rad=8.5,sharp=1.):
    # a spindle from t0 to t1 along the bone, its middle going from angle c0 to c1, half as wide as w degrees
    u=np.clip((t-t0)/(t1-t0),0,1); c=c0+(c1-c0)*u**2.2; wd=w*np.sin(np.pi*np.clip(.03+.93*u,0,1))**(.62*sharp)
    d=(th-c+180)%360-180; r=np.hypot(d/np.maximum(wd,1),0); end=np.maximum(t0-t,t-t1)*L/2; r=np.maximum(r,np.where(end>-1,1+end,0)); put(m,r,np.radians(d)*rad,t*L,where)
for s in 'RL':
    z=1 if s=='R' else -1; out=np.array([0,0,z*1.]); me=sd==s
    t,th,L=polar(S['upperleg01.'+s][0],S['lowerleg01.'+s][0],out); lg=me*np.clip(lw*3-.4,0,1)
    lobe('quads',t,th,L,-.04,1.0,170,181,26,lg)            # rectus femoris
    lobe('quads',t,th,L,.0,1.02,112,166,42,lg)             # vastus lateralis
    lobe('quads',t,th,L,.36,1.06,212,200,36,lg)   # vastus medialis
    lobe('hams',t,th,L,.16,1.02,20,42,31,lg); lobe('hams',t,th,L,.16,1.02,-14,-44,31,lg)
    lobe('adductors',t,th,L,-.02,.74,262,280,38,lg); lobe('flexors',t,th,L,-.2,.2,200,176,30,me)
    t,th,L=polar(S['lowerleg01.'+s][0],S['foot.'+s][0],out); sh=me*(p[:,1]<kneeY+3)
    lobe('calves',t,th,L,.0,.55,38,34,40,sh,5.5); lobe('calves',t,th,L,.0,.6,-42,-34,42,sh,5.5); lobe('calves',t,th,L,.45,.92,0,0,62,sh,4)
    lobe('shins',t,th,L,.05,.85,146,166,24,sh,5)
    t,th,L=polar(S['upperarm01.'+s][0],S['lowerarm01.'+s][0],out); ar=me*np.clip(aw*3-.3,0,1)
    lobe('biceps',t,th,L,.22,1.0,176,190,52,ar,5); lobe('triceps',t,th,L,.12,.86,44,30,36,ar,5); lobe('triceps',t,th,L,.1,.95,-38,-26,38,ar,5)
    for c in (28,95,160): lobe('shoulders',t,th,L,-.32,.56,c,95+(c-95)*.35,34,me*np.clip(aw*2.2,0,1),6)
    t,th,L=polar(S['lowerarm01.'+s][0],S['wrist.'+s][0],out); fo=me*np.clip(aw*3-1,0,1)*(t>-.08)*(t<1)
    for c in (20,95,170,250): lobe('forearms',t,th,L,-.05,.78,c,c,40,fo,4)
    x,y,Z=p[:,0],p[:,1],p[:,2]*z; tor=me*np.clip(1-aw*1.4,0,1)*np.clip(1-hw*1.6,0,1); back=np.clip((.35-nn[:,0])*4,0,1); front=np.clip((nn[:,0]+.1)*4,0,1); shy=shY[1]
    def blob(m,y0,ry,z0,rz,w,ang=0,e=2.3):
        a=np.radians(ang); dy,dz=y-y0,Z-z0; q1=dy*np.cos(a)+dz*np.sin(a); q2=dz*np.cos(a)-dy*np.sin(a)
        put(m,(np.abs(q1/ry)**e+np.abs(q2/rz)**e)**(1/e),q2,q1,w)
    blob('glutes',hipY-1.5,12,9.2,8.6,me*np.clip((.35-nn[:,0])*2.2,0,1),-28)
    blob('glutes',hipY+7.5,6.5,12.5,6.5,me*np.clip((.35-nn[:,0])*2.2,0,1),-20)
    blob('chest',shy-5,6.2,9.5,9.3,tor*front,0); blob('chest',shy-11.5,5.2,9,8.8,tor*front,0)
    top0,bot=shy-19,hipY+(5 if woman else 6); n4=(top0-bot)/4
    for i in range(1,4): blob('abs',bot+n4*(i+.5),n4*.5,3.6,3.5,tor*front,0,3.2)
    blob('obliques',waist+6,14,12.5,6.8,tor,12); blob('lats',shy-19,17,11.5,9.5,tor*back,-22); blob('traps',shy-2,8,8,9,me*back*np.clip(1-aw*2,0,1),0); blob('traps',shy-15,12,4,4.5,tor*back,-12); blob('lowerback',waist+5,15,3.6,3.3,tor*back,0,3)
sm=lambda a,b,x:(lambda u:u*u*(3-2*u))(np.clip((x-a)/(b-a),0,1))
edge=sm(.16,.36,best); groove=sm(.0,.10,best-second)
img=np.zeros((SZ,SZ,3)); have=np.zeros((SZ,SZ),bool); img[ys,xs,0]=np.where(best>.1,who+1,0); img[ys,xs,1]=edge*(.25+.75*groove); img[ys,xs,2]=(.45+.55*shade)*(.55+.45*sm(.2,.85,best))*(.6+.4*groove); have[ys,xs]=True
for _ in range(12):   # past the seams
    for ax,d in ((0,1),(0,-1),(1,1),(1,-1)):
        r=np.roll(have,d,ax)&~have; img[r]=np.roll(img,d,ax)[r]; have|=r
Image.fromarray(np.stack([img[...,0]*12,img[...,1]*255,np.round(img[...,2]*31)*8],-1).astype('u1')).save(f'site/muscles-{sys.argv[1]}.webp',lossless=True,method=6)
# ---- clothes: the skin's own shape, evened out, a little further out, cut at a hem ----
FC=P[F].mean(1)
def smoothstep(a,b,x): u=np.clip((x-a)/(b-a),0,1); return u*u*(3-2*u)
neckD=np.linalg.norm((P-np.array([neckY[0]+(1.2 if not woman else 2),neckY[1]+1.2 if not woman else neckY[1]-1,0]))*np.array([1,0.75 if not woman else .72,1 if not woman else 1.22]),axis=1)
top_y=lambda:np.where(armW>.5,1e3,P[:,1])
if woman:
    hemTop=np.minimum.reduce([neckD-10.5, P[:,1]-(waist+11), np.linalg.norm((P*[1,1,1]*np.array([1,1,0])+np.abs(P)*np.array([0,0,1])-shY-np.array([-1.0,-2.5,1.8]))*np.array([.6,.9,1.15]),axis=1)-6.9, np.where(armW>.6,-5.,50)])
else:
    hemTop=np.minimum.reduce([neckD-8.2, P[:,1]-(hipY+4.5), np.where(armW>0.02,(0.5-tArm)*28,50)])
noHead=np.where((P[:,1]>neckY[1]+3)|(sum(W[:,bi[b]] for b in ["neck03","head"])>.35),-9.,50.); hemTop=np.minimum(hemTop,noHead)
hemSho=np.minimum.reduce([P[:,1]-(kneeY+(14 if woman else 9)), waist-P[:,1], np.where(armW>.3,-9.,50.)])
def cloth(hem,out,sm,flare,lo):
    hem=smooth(np.repeat(np.clip(hem,-9,30)[:,None],3,1),np.ones(NV,bool),4)[:,0]
    mk=hem>-3.2; C=smooth(P,mk,sm); n=normals(C,F); d=((C-P)*n).sum(1); need=out+flare
    C=C+n*np.maximum(need-np.minimum(d,out*.6),need*.5)[:,None]
    C=smooth(C,mk,3,.4); d=((C-P)*N).sum(1); C+=N*np.maximum(lo-d,0)[:,None]
    sel=(hem[F]>-3).all(1)&(hem[F].max(1)>-.2); Wc=W.copy()
    Wc=smooth(Wc,mk,1 if woman else 6)
    return C,F[sel],Wc,hem,FU[sel]
legHem=P[:,1]-(kneeY+(14 if woman else 9))
top=cloth(hemTop,.45 if woman else .75,3 if woman else 14,(0 if woman else .55*np.clip(1-(P[:,1]-hipY-4)/22,0,1)+.3*smoothstep(.15,.5,tArm)*(armW>.3)),.32)
sho=cloth(hemSho,.34 if woman else .55,3 if woman else 8,.45*smoothstep(waist-11,waist-3,P[:,1]) if woman else 1.0*np.clip(1-legHem/26,0,1)*(P[:,1]<hipY-4),.28)
hide=((hemTop[F]>1.4).all(1))|((hemSho[F]>.9).all(1))
# ---- fitted extras (MakeHuman proxies) ----
def proxy(file,scale=True):
    m,a=pack(file); r=a['refs'].reshape(-1,3).astype(int); w=a['weights'].reshape(-1,3); of=a['offsets'].reshape(-1,3).copy().astype(float)
    sc=np.ones(3)
    for ax in range(3):
        if m['scale'][ax]: i,j,d=m['scale'][ax]; sc[ax]=abs(base[i,ax]-base[j,ax])/d
    p=(base[r]*w[:,:,None]).sum(1)+of*sc; q=(W[r]*w[:,:,None]).sum(1); q=np.maximum(q,0); q/=q.sum(1,keepdims=True)
    fs=a['faceSizes']; assert (fs==4).all() or True; fv=a['faceVerts'].astype(int); fu=a['faceUVs'].astype(int); T=[];TU=[];k=0
    st=4 if len(fv)==4*len(fs) else None
    for s in fs:
        ids=list(range(k,k+(st or s))); k+=(st or s)
        for t in ((0,1,2),(0,2,3)) if s==4 else ((0,1,2),): T.append([fv[ids[i]] for i in t]); TU.append([fu[ids[i]] for i in t])
    return conv(p),np.array(T),np.array(TU),a['uvs'].reshape(-1,2),q,a.get('deleteVerts')
parts={}
def emit(name,X,T,TU,uv,w,extra=None,Nn=None):
    n=normals(X,T) if Nn is None else Nn
    key={};ix=[];src=[]
    for f,u in zip(T.reshape(-1),(TU if TU is not None else T).reshape(-1)):
        k=(f,u) if TU is not None else (f,0)
        if k not in key: key[k]=len(src); src.append(k)
        ix.append(key[k])
    s=np.array(src); v=s[:,0]; o=np.argsort(-w[v],1)[:,:4]; ww=np.take_along_axis(w[v],o,1); ww/=ww.sum(1,keepdims=True)
    q=np.round(ww*255).astype(int); q[:,0]+=255-q.sum(1)
    parts[name]=dict(p=X[v].astype('f4'),n=np.round(n[v]*127).astype('i1'),b=o.astype('u1'),w=q.astype('u1'),i=np.array(ix).astype('u2' if len(src)<65536 else 'u4'),
        **({'u':uv[s[:,1]].astype('f4')} if uv is not None else {}),**{k:e[v] for k,e in (extra or {}).items()})
    print(name,len(src),'verts',len(ix)//3,'tris')
def tri(Q): return np.concatenate([Q[:,[0,1,2]],Q[:,[0,2,3]]])
shoeP=proxy('proxies/shoes_shoes05.pack'); foot=np.zeros(NV,bool); foot[shoeP[5].astype(int)]=True
bodyF=~hide&~foot[F].all(1)
emit('body',P,tri(F[bodyF]),tri(FU[bodyF]),UV,W,None,N)
for nm,(C,f,w,h,fu) in (('top',top),('shorts',sho)): emit(nm,C,tri(f),tri(fu),UV,w,{'h':h.astype('f4')},None)
emit('shoes',shoeP[0],*shoeP[1:4],shoeP[4])
for nm,fl in (('hair','hair_ponytail01' if woman else 'hair_short04'),('brows','eyebrows_eyebrow00'+('3' if woman else '1')),('lashes','eyelashes_eyelashes0'+('2' if woman else '1')),('eyes','eyes_low-poly')):
    q=proxy(f'proxies/{fl}.pack'); emit(nm,*q[:4],q[4])
floor=float(shoeP[0][:,1].min()); print('floor',floor)
q=np.nonzero((np.abs(P[:,1]-(shY[1]-13))<8)&(P[:,0]>5)&(armW<.3)&(top[3]<-3)&np.isin(np.arange(NV),used))[0]; print('chest out',len(q),P[q][:6].round(1).tolist(),top[3][q][:6], [len(nb[v]) for v in q[:6]])
if not woman:
    c=top[0]; f=F[(~hide)&(P[F][:,:,1]<shY[1]-6).all(1)&(P[F][:,:,1]>shY[1]-25).all(1)&(armW[F]<.2).all(1)]; print('body faces left under tee',len(f), P[f[:4]].round(1).tolist())
    e={}
    for q in top[1]:
        for a in range(4): k=tuple(sorted((q[a],q[(a+1)%4]))); e[k]=e.get(k,0)+1
    b=[k for k,v in e.items() if v==1 and shY[1]-25<P[k[0],1]<shY[1]-6 and armW[k[0]]<.2]; print('tee open edges',len(b),[ (P[k[0]].round(1).tolist(),top[3][k[0]]) for k in b[:6]])
    d=top[0]-P; i=[v for v in np.unique(top[1]) if shY[1]-25<P[v,1]<shY[1]-6 and P[v,0]>5]; m=np.linalg.norm(d[i],axis=1); print('moved most',m.max(), P[i[m.argmax()]])
chk=(np.abs(P[F].mean(1)[:,1]-(shY[1]-11))<6)&(P[F].mean(1)[:,0]>5); print('chest faces',chk.sum(),'in cloth',(chk&(top[3][F]>-3).all(1)).sum()); bad=np.nonzero(chk)[0]; f=F[bad]; print('nan',np.isnan(top[0]).any(),'cloth area min',np.linalg.norm(np.cross(top[0][f[:,2]]-top[0][f[:,0]],top[0][f[:,3]]-top[0][f[:,1]]),axis=1).min(), 'dup',(np.sort(f,1)[:,1:]==np.sort(f,1)[:,:-1]).any(1).sum(), 'open edges', [int(v) for v in used if len(nb[v])<3 and P[v,1]>shY[1]-20][:20])
# ---- write ----
out=b'';hd={'bones':skel,'floor':floor,'muscles':MUS,'parts':{}}
for n,d in parts.items():
    hd['parts'][n]={}
    for k,a in d.items():
        if k in 'pu' or k=='h':   # 16-bit
            lo=a.min(0);hi=a.max(0);sc=np.maximum(hi-lo,1e-6);a16=np.round((a-lo)/sc*65535).astype('u2'); info=dict(t='q',lo=np.atleast_1d(lo).tolist(),sc=np.atleast_1d(sc).tolist()); a=a16
        else: info=dict(t=a.dtype.str[1:])
        out+=b'\0'*(-len(out)%4); info.update(o=len(out),n=int(a.size),s=1 if a.ndim==1 else a.shape[1]); out+=a.tobytes(); hd['parts'][n][k]=info
h=json.dumps(hd,separators=(',',':')).encode(); h+=b' '*(-len(h)%4)
raw=struct.pack('<I',len(h))+h+out; open(f'out/{sys.argv[1]}.bin','wb').write(raw); print('raw',len(raw),'gz',len(gzip.compress(raw,9)))
