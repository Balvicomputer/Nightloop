'use strict';
const T=THREE,$=id=>document.getElementById(id),TAU=Math.PI*2,R=Math.random,AX=24,AZ=18;
// name, hint, quota, max alive, shadow types (0 wisp,1 hunter,2 cutter,3 armoured,4 splitter), sky hue
const NIGHTS=[['Awakening Meadow','Circle a shadow, then fly into the cyan part of your ribbon. The gold part is solid.',6,4,[0],.64],
['Whispering Forest','Hunters follow you. Lead them together and loop them at once.',9,6,[0,1],.46],
['Moonlit Waters','Red cutters slice your ribbon. Catch them quickly.',11,7,[0,1,2],.56],
['Forgotten Ruins','Armoured shadows need two loops.',12,7,[0,1,3],.72],
['Heart of Darkness','Splitters burst into wisps. Everything hunts tonight.',14,9,[1,2,3,4],.84],
['The Hollow Moon','Loop the Moon while its eye is open. Dash through red rings.',5,2,[0],.76]];
const GIFTS=[['Longer ribbon',()=>G.len+=25],['One more heart',()=>G.maxhp++],['Swifter wings',()=>G.speed+=1.2],['Quicker dash',()=>G.cd*=.65],['Richer blooms heal',()=>G.heal=2]];
const fresh=()=>({len:95,maxhp:4,speed:8.5,cd:1.3,heal:3});
let G=fresh(),S='menu',night=0,score=0,got=0,t=0,spawnT=0,combo=0,comboT=0,p,trail=[],foes=[],orbs=[],waves=[],boss=null;
let save={best:0,night:0,gifts:null,mute:false,low:false};
try{const s=JSON.parse(localStorage.getItem('nightloop3d'));if(s&&typeof s=='object'){Object.assign(save,s);save.night=Math.min(5,Math.max(0,save.night|0));save.best=+save.best||0}}catch(e){}
const store=()=>{try{localStorage.setItem('nightloop3d',JSON.stringify(save))}catch(e){}};

// ---------- audio: synthesised tones and a soft chord pad ----------
let ac,padT=0;
function note(f,d=.5,v=.07,type='sine'){if(!ac||save.mute)return;const o=ac.createOscillator(),g=ac.createGain(),n=ac.currentTime;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.001,n);g.gain.linearRampToValueAtTime(v,n+.02);g.gain.exponentialRampToValueAtTime(.001,n+d);o.connect(g).connect(ac.destination);o.start(n);o.stop(n+d)}

// ---------- scene ----------
const ren=new T.WebGLRenderer({canvas:$('c'),antialias:true});ren.toneMapping=T.ACESFilmicToneMapping;ren.shadowMap.type=T.PCFSoftShadowMap;ren.toneMappingExposure=1.15;
const scene=new T.Scene();scene.background=new T.Color();scene.fog=new T.Fog(0,24,62);
const cam=new T.PerspectiveCamera(52,1,.1,200);
const hemi=new T.HemisphereLight(0x8899ff,0x1f3f30,.65),moonL=new T.DirectionalLight(0xbfceff,.75);moonL.position.set(-12,25,8);moonL.castShadow=true;
Object.assign(moonL.shadow.camera,{left:-35,right:35,top:28,bottom:-28});moonL.shadow.mapSize.set(1024,1024);scene.add(hemi,moonL);
const std=(color,o={})=>new T.MeshStandardMaterial(Object.assign({color,roughness:.8},o));
function mesh(geo,mat,x=0,y=0,z=0,parent=scene){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m}
const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),f=g.createRadialGradient(32,32,0,32,32,32);f.addColorStop(0,'#fff');f.addColorStop(.25,'#fff8');f.addColorStop(1,'#fff0');g.fillStyle=f;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();
function glow(color,size,parent=scene,op=1){const s=new T.Sprite(new T.SpriteMaterial({map:glowTex,color,opacity:op,blending:T.AdditiveBlending,depthWrite:false}));s.scale.set(size,size,1);parent.add(s);return s}
const ball=new T.SphereGeometry(1,16,12);
function orb(parent,mat,x,y,z,sx,sy=sx,sz=sx){const m=mesh(ball,mat,x,y,z,parent);m.scale.set(sx,sy,sz);return m}

// ground with noise colouring and gentle height
const noise=(x,z)=>Math.sin(x*.21)*Math.cos(z*.17)+Math.sin(x*.53+z*.37)*.5+Math.sin(x*1.7-z*1.3)*.2;
const gg=new T.PlaneGeometry(110,90,110,90);gg.rotateX(-Math.PI/2);
{const a=gg.attributes.position,col=[],c=new T.Color();for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getZ(i),out=Math.max(0,Math.abs(x)-AX,Math.abs(z)-AZ);a.setY(i,noise(x,z)*.12+out*(.25+noise(x*.6,z*.6)*.12)-.15);c.setHSL(.33+noise(x*.7,z*.9)*.03,.5,.2+noise(x*1.3,z)*.04);col.push(c.r,c.g,c.b)}gg.setAttribute('color',new T.Float32BufferAttribute(col,3));gg.computeVertexNormals()}
mesh(gg,std(0xffffff,{vertexColors:true,roughness:.95})).receiveShadow=true;

// instanced grass with wind in the vertex shader
const wind={value:0},dummy=new T.Object3D();
const blade=new T.ConeGeometry(.05,.55,3);blade.translate(0,.27,0);
const grassMat=std(0x3f8f4a);grassMat.onBeforeCompile=s=>{s.uniforms.wind=wind;s.vertexShader='uniform float wind;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sin(wind*1.8+instanceMatrix[3].x*.7+instanceMatrix[3].z)*position.y*.35;')};
const grass=new T.InstancedMesh(blade,grassMat,9000);
function scatter(m,i,x,y,z,s,ry=R()*TAU){dummy.position.set(x,y,z);dummy.rotation.set(0,ry,0);dummy.scale.setScalar(s);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix)}
for(let i=0;i<9000;i++){const x=R()*70-35,z=R()*54-27;scatter(grass,i,x,noise(x,z)*.12-.18,z,.5+R()*.9)}scene.add(grass);

// trees, rocks and mushrooms around the edge
const leaf=std(0x1f5c45),stone=std(0x737b91,{roughness:.7,flatShading:true}),cap=std(0x6df0e0,{emissive:0x1b8f99,roughness:.4}),cream=std(0xe8dcc0);
const rock=new T.DodecahedronGeometry(1),dome=new T.SphereGeometry(1,12,8,0,TAU,0,Math.PI/2);
for(let i=0;i<45;i++){const x=R()*56-28,z=R()*40-20;if(i%2){const m=mesh(rock,stone,x,.1,z);m.scale.set(.3+R()*.6,.25+R()*.3,.4+R()*.4);m.rotation.y=R()*3;m.castShadow=true}else{mesh(new T.CylinderGeometry(.08,.12,.6,6),cream,x,.25,z);mesh(dome,cap,x,.5,z).scale.set(.35,.25,.35);glow(0x55ffee,1.6,scene,.3).position.set(x,.6,z)}}
// themed set pieces: water (night 3) and ruins (night 4 onward)
const water=mesh(new T.CircleGeometry(8,48),std(0x2a6f9f,{roughness:.08,metalness:.7,transparent:true,opacity:.75}),10,.08,-4);water.rotation.x=-Math.PI/2;
const ruins=new T.Group();scene.add(ruins);for(let i=0;i<14;i++){const a=i/14*TAU,h=1.5+R()*3.5,m=mesh(new T.CylinderGeometry(.5,.6,h,8),stone,Math.cos(a)*15,h/2,Math.sin(a)*12,ruins);m.castShadow=true;mesh(new T.BoxGeometry(1.5,.35,1.5),stone,m.position.x,h,m.position.z,ruins)}
// sky: stars, the distant moon and drifting motes
const pts=(n,f,color,size)=>{const a=[];for(let i=0;i<n;i++)a.push(...f());const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(a,3));const m=new T.Points(g,new T.PointsMaterial({color,size,map:glowTex,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false}));scene.add(m);return m};
const stars=pts(500,()=>[R()*200-100,8+R()*45,-55-R()*30],0xffffff,.7),motes=pts(250,()=>[R()*64-32,.5+R()*6,R()*48-24],0xd8ff8a,.28);
const sky=glow(0xcfd8ff,22);sky.position.set(-25,22,-65);sky.material.fog=false;

// ---------- vegetation: procedural bark maps, branching trunks, wind-blown leaf cards ----------
const vn=(x,y)=>{const h=(a,b)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5;return s-Math.floor(s)},i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u*=u*(3-2*u);v*=v*(3-2*v);return (h(i,j)*(1-u)+h(i+1,j)*u)*(1-v)+(h(i,j+1)*(1-u)+h(i+1,j+1)*u)*v};
const height=(x,y)=>vn(x/7,y/28)*.6+vn(x/3,y/9)*.3+vn(x/22,y/22)*.1;
function tex(fn){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),im=g.createImageData(128,128);for(let y=0;y<128;y++)for(let x=0;x<128;x++)im.data.set([...fn(x,y),255],(y*128+x)*4);g.putImageData(im,0,0);const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t}
const barkMap=tex((x,y)=>{const h=height(x,y),m=vn(x/19+5,y/19)>.68;return m?[50+h*50,85+h*60,40]:[45+h*110,32+h*80,25+h*55]});
const barkNormal=tex((x,y)=>{const dx=(height(x-1,y)-height(x+1,y))*3,dy=(height(x,y+1)-height(x,y-1))*3,l=Math.hypot(dx,dy,1);return[128+127*dx/l,128+127*dy/l,128+127/l]});
const barkRough=tex((x,y)=>{const v=vn(x/19+5,y/19)>.68?250:150+height(x,y)*90;return[v,v,v]});
const barkAO=tex((x,y)=>{const v=120+height(x,y)*135;return[v,v,v]});
const barkMat=std(0xffffff,{map:barkMap,normalMap:barkNormal,roughnessMap:barkRough,aoMap:barkAO,roughness:1});
const leafTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');for(let i=0;i<9;i++){g.save();g.translate(32+Math.cos(i*2.4)*i*2.4,32+Math.sin(i*2.4)*i*2.4);g.rotate(i*2.4);g.fillStyle=`hsl(0,0%,${70+i*3}%)`;g.beginPath();g.ellipse(0,0,12,5,0,0,TAU);g.fill();g.fillStyle='#999';g.fillRect(-11,-.5,22,1);g.restore()}return new T.CanvasTexture(c)})();
const windVS=s=>{s.uniforms.wind=wind;s.vertexShader='uniform float wind;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat ph=modelMatrix[3].x+modelMatrix[3].z*1.7;float up=instanceMatrix[3].y;transformed.x+=(sin(wind*1.1+ph)*.035*up+sin(wind*3.3+ph+instanceMatrix[3].x*4.)*.06);transformed.z+=sin(wind*2.6+instanceMatrix[3].z*3.+ph)*.05;')};
function leafMat(glowing){const m=std(0xffffff,{map:leafTex,alphaTest:.4,side:T.DoubleSide,roughness:.65,emissive:0x000000});m.onBeforeCompile=s=>{windVS(s);
 // light bleeding through thin leaves (a subsurface approximation)
 s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\nfloat back=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);totalEmissiveRadiance+=diffuseColor.rgb*(back*.35+${glowing?'.7':'.04'});`)};
 m.customProgramCacheKey=()=>'leaf'+glowing;return m}
const leafDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:leafTex,alphaTest:.4});leafDepth.onBeforeCompile=windVS;

// append one tapered, gnarled limb from a to b into shared arrays
function limb(A,a,b,r0,r1,gnarl){const g=new T.CylinderGeometry(r1,r0,1,9,6,true),pos=g.attributes.position,d=b.clone().sub(a),len=d.length(),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize()),v=new T.Vector3();
 for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);const f=v.y+.5,ang=Math.atan2(v.z,v.x),k=1+(vn(ang*3+a.x*5,f*5)-.5)*.5;v.x*=k;v.z*=k;v.y=(f)*len;v.x+=Math.sin(f*Math.PI)*gnarl*Math.sin(a.y+b.x);v.z+=Math.sin(f*Math.PI)*gnarl*Math.cos(b.z+a.x);v.applyQuaternion(q).add(a);pos.setXYZ(i,v.x,v.y,v.z)}
 g.computeVertexNormals();const n=g.toNonIndexed();A.p.push(...n.attributes.position.array);A.n.push(...n.attributes.normal.array);const uv=n.attributes.uv.array;for(let i=0;i<uv.length;i+=2)A.u.push(uv[i]*2,uv[i+1]*len*.6)}
// trunk height, radius, branch count, twist, leaves, leaf hue, saturation, lightness, leaf size, glow
const SPECIES=[[5,.8,9,.35,520,.32,.5,.28,.75],[2.6,.25,6,.15,240,.27,.6,.38,.55],[3.4,.45,7,.9,300,.76,.45,.4,.6],[3,.35,7,.3,380,.93,.7,.7,.55],[3.8,.45,8,.6,0,0,0,0,0],[3.2,.35,7,.45,300,.5,.85,.5,.55,true],[5.5,.4,8,.1,450,.4,.45,.22,.65]];
const V=(x,y,z)=>new T.Vector3(x,y,z);
const protos=SPECIES.map(([h,r,nb,tw,nl,hue,sat,lit,ls,glowing])=>{const A={p:[],n:[],u:[]},tips=[],top=V(R()*tw-tw/2,h,R()*tw-tw/2);
 limb(A,V(0,-.2,0),top,r,r*.45,tw*.5);
 for(let i=0;i<6;i++){const a=i/6*TAU+R();limb(A,V(0,r*1.4,0),V(Math.cos(a)*r*(2+R()),-.25,Math.sin(a)*r*(2+R())),r*.5,.03,.1)}
 for(let i=0;i<nb;i++){const f=.45+i/nb*.55,a=i*2.4+R(),s=top.clone().multiplyScalar(f),e=s.clone().add(V(Math.cos(a)*(1+R()*h*.3),.5+R()*1.3,Math.sin(a)*(1+R()*h*.3)));limb(A,s,e,r*(.55-f*.3),r*.1,tw);tips.push(e);
  for(let j=0;j<2;j++){const e2=e.clone().add(V(R()*2-1,R(),R()*2-1));limb(A,e,e2,r*.1,.02,tw*.4);tips.push(e2)}}
 const wg=new T.BufferGeometry();wg.setAttribute('position',new T.Float32BufferAttribute(A.p,3));wg.setAttribute('normal',new T.Float32BufferAttribute(A.n,3));wg.setAttribute('uv',new T.Float32BufferAttribute(A.u,2));wg.setAttribute('uv2',new T.Float32BufferAttribute(A.u,2));
 let leaves=null;if(nl){const lg=new T.PlaneGeometry(1,1);lg.boundingSphere=new T.Sphere(V(0,h,0),h+3);leaves=new T.InstancedMesh(lg,leafMat(!!glowing),nl);const c=new T.Color();
  for(let i=0;i<nl;i++){const t0=tips[i%tips.length];dummy.position.set(t0.x+R()*1.6-.8,t0.y+R()*1.1-.4,t0.z+R()*1.6-.8);dummy.rotation.set(R()*2-1.6,R()*TAU,R()-.5);dummy.scale.setScalar(ls*(.6+R()*.8));dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);leaves.setColorAt(i,c.setHSL(hue+R()*.05,sat,lit*(.7+R()*.6)))}
  leaves.castShadow=true;leaves.customDepthMaterial=leafDepth}
 return{wg,leaves,h}});
const contact=new T.MeshBasicMaterial({map:glowTex,color:0x000000,transparent:true,opacity:.65,depthWrite:false}),leafSets=[],shafts=[];
const shaftTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=128;const g=c.getContext('2d');for(let i=0;i<64;i++){const f=g.createLinearGradient(0,0,0,128),a=Math.sin(i/64*Math.PI)**3*(.5+vn(i/5,1)*.5);f.addColorStop(0,`rgba(255,255,255,${a})`);f.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=f;g.fillRect(i,0,1,128)}return new T.CanvasTexture(c)})();
function plant(sp,x,z,s){const P=protos[sp],g=new T.Group();g.position.set(x,noise(x,z)*.12+Math.max(0,Math.abs(x)-AX,Math.abs(z)-AZ)*.22-.2,z);g.rotation.y=R()*TAU;g.scale.setScalar(s);scene.add(g);
 const w=mesh(P.wg,barkMat,0,0,0,g);w.castShadow=w.receiveShadow=true;
 if(P.leaves){const l=P.leaves.clone();l.instanceColor=P.leaves.instanceColor;l.customDepthMaterial=leafDepth;g.add(l);leafSets.push({l,x,z,n:l.count})}
 const d=mesh(new T.PlaneGeometry(4,4),contact,0,.3,0,g);d.rotation.x=-Math.PI/2}
for(let i=0;i<16;i++){const x=-AX-2+i*(2*AX+4)/15+R()*2;plant([0,6,1,3,6,0,2,5][i%8],x,-AZ-2-R()*2,.9+R()*.35);if(i%2)plant([6,0,4][i%3],x+1.5,-AZ-7-R()*3,1+R()*.4)}
for(const side of[-1,1])for(let i=0;i<8;i++){const sp=[1,3,2,5,0,4,6,1][(i+(side>0?3:0))%8];plant(sp,side*(AX+1.5+R()*3),-AZ+3+i*4.6+R(),.75+R()*.35)}
for(const[x,z]of[[-AX+3,-AZ+3],[AX-3,-AZ+4],[-AX+2,6],[AX-2,-3]]){plant(1,x,z,.7);const l=mesh(new T.PlaneGeometry(3,9),new T.MeshBasicMaterial({map:shaftTex,color:0x9fbfff,transparent:true,opacity:.12,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}),x+1,4,z);l.rotation.z=-.35;shafts.push(l)}
const fall=pts(160,()=>[R()*56-28,R()*7,R()*40-20],0xc8e070,.35);fall.material.blending=T.NormalBlending;fall.material.map=leafTex;

// ---------- environment light, planar water reflection and final grade ----------
const pmrem=new T.PMREMGenerator(ren),envs={};
function envFor(n){if(!envs[n]){const s=new T.Scene(),g=new T.SphereGeometry(10,32,16),a=g.attributes.position,col=[],c=new T.Color();for(let i=0;i<a.count;i++){const y=a.getY(i)/10;c.setHSL(NIGHTS[n][5],.5,y>0?.08+y*.25:.04);col.push(c.r,c.g,c.b)}g.setAttribute('color',new T.Float32BufferAttribute(col,3));s.add(new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide})));const m=new T.Mesh(new T.SphereGeometry(.8),new T.MeshBasicMaterial({color:new T.Color(n==5?3:2,2.2,3)}));m.position.set(-5,6,-4);s.add(m);envs[n]=pmrem.fromScene(s).texture}return envs[n]}
const refRT=new T.WebGLRenderTarget(512,512),mirror=new T.PerspectiveCamera(),clip=[new T.Plane(new T.Vector3(0,1,0),-.1)];
water.material=new T.ShaderMaterial({uniforms:{tex:{value:refRT.texture},mat:{value:new T.Matrix4()},time:wind},vertexShader:'uniform mat4 mat;varying vec4 q;varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;q=mat*p;gl_Position=projectionMatrix*viewMatrix*p;}',fragmentShader:'uniform sampler2D tex;uniform float time;varying vec4 q;varying vec3 w;void main(){vec2 r=vec2(sin(w.x*3.+time*2.),cos(w.z*3.5+time*1.7))*.006;vec3 c=texture2D(tex,q.xy/q.w+r).rgb;gl_FragColor=vec4(mix(vec3(.03,.16,.24),c,.65),1.);}'});
function reflect(){mirror.copy(cam);mirror.position.y=.16-cam.position.y;mirror.up.set(0,1,0);mirror.lookAt(look.x,.16,look.z);mirror.updateMatrixWorld();
 water.material.uniforms.mat.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
 water.visible=false;ren.clippingPlanes=clip;ren.setRenderTarget(refRT);ren.render(scene,mirror);ren.clippingPlanes=[];ren.setRenderTarget(null);water.visible=true}
const rt=new T.WebGLRenderTarget(4,4,{samples:4}),postCam=new T.OrthographicCamera(-1,1,1,-1,0,1),postScene=new T.Scene();
const post=new T.ShaderMaterial({uniforms:{tex:{value:rt.texture},blur:{value:new T.Vector2()},tint:{value:new T.Vector3(1,1,1)},sat:{value:1.1}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D tex;uniform vec2 blur;uniform vec3 tint;uniform float sat;varying vec2 v;void main(){vec3 c=vec3(0.);for(int i=0;i<6;i++)c+=texture2D(tex,v-blur*float(i)/5.).rgb;c/=6.;float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat)*tint;c=(c-.5)*1.08+.5;float d=distance(v,vec2(.5));gl_FragColor=vec4(c*(1.-d*d*.55),1.);}'});
postScene.add(new T.Mesh(new T.PlaneGeometry(2,2),post));
// night tints: red, green, blue, saturation
const GRADE=[[.95,1,1.08,1.1],[.92,1.06,1,1.15],[.9,1,1.14,1.05],[1.02,.96,1.08,1],[1.1,.9,1.12,1.1],[1.02,.94,1.14,1.05]];

// ---------- the firefly ----------
const fly=new T.Group();fly.scale.setScalar(1.5);scene.add(fly);
const shell=std(0x3a2a22,{roughness:.35,metalness:.3}),lamp=std(0xffe08a,{emissive:0xffb626,emissiveIntensity:1.6}),eye=std(0x080808,{roughness:.1}),wingM=std(0xcfefff,{transparent:true,opacity:.45,emissive:0x335566,side:T.DoubleSide});
orb(fly,shell,0,0,0,.3,.27,.34);orb(fly,lamp,0,-.04,-.42,.3,.27,.36);orb(fly,shell,0,.08,.38,.24);
for(const s of[-1,1]){orb(fly,eye,s*.13,.14,.54,.09);orb(fly,std(0xffffff,{emissive:0xffffff}),s*.14,.17,.62,.025);const a=mesh(new T.CylinderGeometry(.012,.012,.45,4),shell,s*.14,.42,.48,fly);a.rotation.set(.5,0,-s*.4);orb(fly,lamp,s*.23,.62,.59,.045)}
const wings=[-1,1].map(s=>{const pivot=new T.Group();pivot.position.set(s*.16,.22,0);fly.add(pivot);orb(pivot,wingM,s*.48,0,-.12,.5,.015,.23);return pivot});
const flyGlow=glow(0xffc04a,2.4,fly,.65);flyGlow.position.z=-.45;
const lampL=new T.PointLight(0xffb84d,2.2,12,2),trailL=new T.PointLight(0xffaa33,1.2,9,2);scene.add(lampL,trailL);

// ---------- ribbon: a tapered strip rebuilt from the trail ----------
const MAXT=260,ribPos=new Float32Array(MAXT*6),ribCol=new Float32Array(MAXT*6),ribG=new T.BufferGeometry();
ribG.setAttribute('position',new T.BufferAttribute(ribPos,3));ribG.setAttribute('color',new T.BufferAttribute(ribCol,3));
{const ix=[];for(let i=0;i<MAXT-1;i++){const a=i*2;ix.push(a,a+1,a+2,a+1,a+3,a+2)}ribG.setIndex(ix)}
const ribbon=mesh(ribG,new T.MeshBasicMaterial({vertexColors:true,blending:T.AdditiveBlending,transparent:true,side:T.DoubleSide,depthWrite:false}));ribbon.frustumCulled=false;
function buildRibbon(){const n=Math.min(trail.length,MAXT);for(let i=0;i<n;i++){const a=trail[i],b=trail[Math.min(n-1,i+1)],c=trail[Math.max(0,i-1)];let dx=b.x-c.x,dz=b.z-c.z,l=Math.hypot(dx,dz)||1;const f=i/n,w=.05+f*.2,pulse=.75+.25*Math.sin(i*.4-t*9),y=1.1+Math.sin(i*.25+t*3)*.07;
 ribPos.set([a.x-dz/l*w,y,a.z+dx/l*w,a.x+dz/l*w,y,a.z-dx/l*w],i*6);const col=i<n>>1?[.1*pulse,.75*pulse,pulse]:[pulse,(blocked>0?.25:.7)*pulse,.12];ribCol.set([...col,...col],i*6)}
 ribG.setDrawRange(0,Math.max(0,n-1)*6);ribG.attributes.position.needsUpdate=ribG.attributes.color.needsUpdate=true}

// ---------- flowers (bloom where shadows are caught) and sparks ----------
const flowers=[],petalG=ball,stemG=new T.CylinderGeometry(.03,.04,1,5);
function bloom(x,z,giant){const g=new T.Group(),h=giant?1.4:.5+R()*.3,c=new T.Color().setHSL(R(),.8,.65),pm=std(c,{emissive:c,emissiveIntensity:.35});
 mesh(stemG,leaf,0,h/2,0,g).scale.y=h;const k=giant?2.2:1,n=5+(R()*3|0);for(let i=0;i<n;i++){const a=i/n*TAU,m=orb(g,pm,Math.cos(a)*.2*k,h,Math.sin(a)*.2*k,.18*k,.05*k,.1*k);m.rotation.y=-a}orb(g,lamp,0,h+.04,0,.09*k);
 g.position.set(x+R()-.5,0,z+R()-.5);g.scale.setScalar(.01);scene.add(g);flowers.push({g,s:0});if(flowers.length>90)scene.remove(flowers.shift().g)}
const sparks=[];
function burst(x,z,color,n=14){for(let i=0;i<n&&sparks.length<180;i++){const s=glow(color,.5);s.position.set(x,1.1,z);sparks.push({s,v:new T.Vector3(R()*8-4,R()*6,R()*8-4),life:.9})}}

// ---------- shadows, projectiles and the Moon ----------
const dark=std(0x140a24,{roughness:.3,emissive:0x1a0830}),COL=[0x8a5cff,0xff4fc0,0xff3a3a,0x5fa8ff,0x3dffb0];
function addFoe(type,at){let x,z;if(at){x=at.x+R()*3-1.5;z=at.z+R()*3-1.5}else{let n=0;do{const a=R()*TAU,d=9+R()*6;x=Math.max(-AX+2,Math.min(AX-2,p.x+Math.cos(a)*d));z=Math.max(-AZ+2,Math.min(AZ-2,p.z+Math.sin(a)*d))}while(Math.hypot(x-p.x,z-p.z)<7&&++n<20)}
 const m=new T.Group(),e=std(COL[type],{emissive:COL[type],emissiveIntensity:1.5}),r=type==3?.75:type==4?.7:.55;
 orb(m,dark,0,0,0,r);for(let i=0;i<6;i++){const a=i/6*TAU;orb(m,dark,Math.cos(a)*r*.8,-.2,Math.sin(a)*r*.8,r*.4)}for(const s of[-1,1])orb(m,e,s*.2,.12,r*.9,.11);glow(COL[type],r*4,m,.45);
 const ring=mesh(new T.TorusGeometry(r*1.25,.07,6,24),e,0,0,0,m);ring.visible=type==3;scene.add(m);const a=R()*TAU;
 foes.push({x,z,type,hp:type==3?2:1,born:1.2,vx:Math.cos(a)*2,vz:Math.sin(a)*2,m,ring,r})}
const ringG=new T.RingGeometry(.9,1,48);ringG.rotateX(-Math.PI/2);
function addOrb(x,z,a,v){const m=glow(0xff4f70,1.5);orbs.push({x,z,vx:Math.cos(a)*v,vz:Math.sin(a)*v,m,life:7})}
function makeBoss(){const m=new T.Group(),skin=std(0x8f86b8,{roughness:.9,flatShading:true,emissive:0x1d1640});mesh(new T.IcosahedronGeometry(2,2),skin,0,0,0,m).castShadow=true;
 const white=orb(m,std(0xffffff,{emissive:0x999999}),0,0,1.65,.9,.9,.5),iris=orb(m,std(0xff2a6a,{emissive:0xff2a6a}),0,0,2.1,.4),lid=orb(m,dark,0,0,1.65,.95,.16,.55);
 const halo=glow(0x7a5cff,11,m,.5);for(let i=0;i<8;i++)mesh(rock,skin,Math.cos(i/8*TAU)*3,Math.sin(i)*.6,Math.sin(i/8*TAU)*3,m).scale.setScalar(.3);
 scene.add(m);return{x:0,z:-7,y:16,hp:5,open:false,time:4,shoot:4,wave:9,m,white,iris,lid,halo}}

// ---------- flow ----------
function ui(title,msg,btns){$('h').textContent=title;$('m').textContent=msg;const box=$('b');box.textContent='';for(const[label,fn]of btns){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{try{ac=ac||new AudioContext();ac.resume()}catch(e){}b.blur();fn(b)};box.append(b)}$('ui').style.display='flex'}
function quality(){ren.shadowMap.enabled=!save.low;moonL.castShadow=!save.low;ren.setPixelRatio(save.low?1:Math.min(2,devicePixelRatio||1));grass.count=save.low?2500:9000;scene.traverse(o=>{if(o.material)o.material.needsUpdate=true});resize()}
function resize(){ren.setSize(innerWidth,innerHeight,false);const pr=ren.getPixelRatio();rt.setSize(innerWidth*pr,innerHeight*pr);cam.aspect=innerWidth/innerHeight;cam.fov=cam.aspect<1?72:52;cam.updateProjectionMatrix()}
const opts=back=>[[save.mute?'Sound: off':'Sound: on',b=>{save.mute=!save.mute;store();b.textContent=save.mute?'Sound: off':'Sound: on'}],[save.low?'Graphics: low':'Graphics: high',b=>{save.low=!save.low;store();quality();b.textContent=save.low?'Graphics: low':'Graphics: high'}]];
function home(){S='menu';const b=[['New game',()=>{G=fresh();score=0;startNight(0)}]];if(save.night&&save.gifts)b.unshift([`Continue: night ${save.night+1}`,()=>{G=Object.assign(fresh(),save.gifts);score=0;startNight(save.night)}]);
 ui('Nightloop 3D',`Shadows have swallowed the meadow. Fly rings of light around them and wake the world. Drag or WASD to fly, Space or Dash to dash. Best score: ${save.best}`,b.concat(opts()))}
function clearStage(){for(const f of foes)scene.remove(f.m);for(const o of orbs)scene.remove(o.m);for(const w of waves)scene.remove(w.m);if(boss)scene.remove(boss.m);foes=[];orbs=[];waves=[];trail=[];boss=null;for(const f of fences)scene.remove(f.m);fences=[]}
function startNight(n){clearStage();night=n;got=0;combo=0;spawnT=1;p={x:0,z:8,dx:0,dz:-1,vx:0,vz:0,hp:G.maxhp,inv:2,dash:0,cool:0};if(n==5)boss=makeBoss();scene.environment=envFor(n);water.visible=n==2;ruins.visible=n==3||n==4;S='intro';
 ui(`Night ${n+1}: ${NIGHTS[n][0]}`,NIGHTS[n][1],[['Fly',()=>{S='play';clearInput();$('ui').style.display='none'}]])}
function win(){score+=p.hp*50;save.best=Math.max(save.best,score);
 if(night==5){S='won';save.night=0;store();scene.remove(boss.m);for(let i=0;i<40;i++)bloom(R()*30-15,R()*20-10,i<6);burst(boss.x,boss.z,0xffe9a8,80);[523,659,784,1047].forEach((f,i)=>setTimeout(()=>note(f,2,.1),i*250));
  ui('Dawn','The Hollow Moon cracks open and gives back the light it swallowed. The meadow wakes. Made with Three.js (MIT licence). Score '+score+'.',[['Main menu',()=>{G=fresh();home()}]]);return}
 S='gift';const pick=[GIFTS[night],GIFTS[(night+2)%5]];ui('Night survived','Choose one gift to keep.',pick.map(([n,f])=>[n,()=>{f();save.night=night+1;save.gifts=G;store();startNight(night+1)}]))}
function hurt(){if(p.inv>0||p.dash>0||S!='play')return;p.hp--;p.inv=1.8;trail=[];combo=0;note(110,.5,.2,'sawtooth');burst(p.x,p.z,0xff5050);
 if(p.hp<=0){S='lost';save.best=Math.max(save.best,score);store();ui('Your light went out','Your gifts are kept.',[['Retry this night',()=>startNight(night)],['Main menu',home]])}}
function pause(){if(S!='play')return;S='pause';ui('Paused','The shadows will wait.',[['Resume',()=>{S='play';clearInput();$('ui').style.display='none'}],...opts(),['Main menu',home]])}

// ---------- rules: loops are closed on the ground plane ----------
// The older (cyan) half of the ribbon is the gate: touching it closes the loop. The newer (gold)
// half is solid, except the few points right behind the firefly. Finished loops stay as a short fence.
let fences=[],decay=0,blocked=0;
const near=(q,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,k=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.z-a.z)*dz)/(dx*dx+dz*dz||1)));return{x:a.x+dx*k,z:a.z+dz*k}};
const dist=(q,a,b)=>{const n=near(q,a,b);return Math.hypot(q.x-n.x,q.z-n.z)};
function walls(){const w=[],n=trail.length;for(let i=n>>1;i<n-10;i++)w.push([trail[i],trail[i+1]]);for(const f of fences)for(let i=0;i<f.pts.length-1;i++)w.push([f.pts[i],f.pts[i+1]]);return w}
function fence(poly){const pts=poly.slice(5,-5);if(pts.length<2)return;const v=[];for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];v.push(a.x,.1,a.z,b.x,.1,b.z,a.x,1.7,a.z,b.x,.1,b.z,b.x,1.7,b.z,a.x,1.7,a.z)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));const m=mesh(g,new T.MeshBasicMaterial({color:0x8fefff,transparent:true,opacity:.4,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false}));fences.push({pts,life:2,m})}
function step(dx,dz){const o={x:p.x,z:p.z},c={x:Math.max(-AX,Math.min(AX,o.x+dx)),z:Math.max(-AZ,Math.min(AZ,o.z+dz))},n=trail.length;
 for(let i=0;i<Math.min(n>>1,n-13);i++)if(dist(c,trail[i],trail[i+1])<.45||cross(o,c,trail[i],trail[i+1])){
  if(walls().some(([a,b])=>cross(o,c,a,b)))break;const poly=trail.slice(i).concat(c);p.x=c.x;p.z=c.z;trail=[];capture(poly);fence(poly);return}
 const w=walls();
 for(let k=0;k<2;k++)for(const[a,b]of w){const q=near(c,a,b);if(Math.hypot(c.x-q.x,c.z-q.z)>=.3)continue;const r=near(o,a,b),l=Math.hypot(o.x-r.x,o.z-r.z)||1,nx=(o.x-r.x)/l,nz=(o.z-r.z)/l,pen=.3-((c.x-q.x)*nx+(c.z-q.z)*nz);if(pen>0){c.x+=nx*pen;c.z+=nz*pen;blocked=.2}}
 if(w.some(([a,b])=>cross(o,c,a,b)||(dist(c,a,b)<.15&&dist(o,a,b)>=.15))){blocked=.2;return}
 p.x=c.x;p.z=c.z;const last=trail[trail.length-1];if(!last||Math.hypot(p.x-last.x,p.z-last.z)>=.3){trail.push({x:p.x,z:p.z});while(trail.length>G.len)trail.shift()}}
const side=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
const cross=(a,b,c,d)=>side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
function inside(o,poly){let r=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.z>o.z)!=(b.z>o.z)&&o.x<(b.x-a.x)*(o.z-a.z)/(b.z-a.z)+a.x)r=!r}return r}
function capture(poly){let n=0;const born=[];
 foes=foes.filter(f=>{if(f.born>0||!inside(f,poly))return true;if(--f.hp>0){f.born=.7;f.ring.visible=false;note(220);return true}n++;bloom(f.x,f.z);bloom(f.x,f.z);burst(f.x,f.z,COL[f.type]);if(f.type==4)born.push({x:f.x,z:f.z});scene.remove(f.m);return false});
 for(const a of born){addFoe(0,a);addFoe(0,a)}
 orbs=orbs.filter(o=>{if(!inside(o,poly))return true;scene.remove(o.m);return false});
 for(let i=0;i<poly.length;i+=5)burst(poly[i].x,poly[i].z,0xffd76a,1);
 if(n){combo=comboT>0?combo+1:1;comboT=6;got+=n;score+=10*n*n*combo;for(let i=0;i<Math.min(n,4);i++)setTimeout(()=>note([523,659,784,988][i],.8),i*80);
  if(n>=G.heal&&p.hp<G.maxhp)p.hp++;if(n>=3)bloom(p.x,p.z,true)}
 if(boss&&boss.open&&inside(boss,poly)){boss.hp--;boss.open=false;boss.time=3;score+=250;burst(boss.x,boss.z,0xffffff,40);bloom(boss.x,boss.z,true);note(98,1.2,.2,'triangle')}}

function update(dt,ix,iz){t+=dt;p.inv-=dt;p.dash-=dt;p.cool-=dt;comboT-=dt;
 const l=Math.hypot(ix,iz);if(l>.2){p.dx=ix/l;p.dz=iz/l}
 const v=l>.2?G.speed*Math.min(1,l):0,k=Math.min(1,dt*9);p.vx+=((l>.2?p.dx:0)*v-p.vx)*k;p.vz+=((l>.2?p.dz:0)*v-p.vz)*k;
 const mx=(p.dash>0?p.dx*24:p.vx)*dt,mz=(p.dash>0?p.dz*24:p.vz)*dt,ox=p.x,oz=p.z,parts=Math.max(1,Math.ceil(Math.hypot(mx,mz)/.1));
 blocked-=dt;for(let i=0;i<parts;i++)step(mx/parts,mz/parts);
 // a resting or blocked ribbon unravels from its tail, so nobody stays trapped
 if(Math.hypot(p.x-ox,p.z-oz)<2*dt){if((decay+=dt)>.06){trail.shift();decay=0}}
 fences=fences.filter(f=>{if((f.life-=dt)>0){f.m.material.opacity=.4*Math.min(1,f.life);return true}scene.remove(f.m);return false});
 const N=NIGHTS[night];
 if((spawnT-=dt)<=0&&foes.length<N[3]){addFoe(N[4][R()*N[4].length|0]);spawnT=.9}
 for(const f of foes){if((f.born-=dt)>0)continue;
  if(f.type==1||f.type==2){let q=p;if(f.type==2&&trail.length>30)q=trail[trail.length>>1];const d=Math.hypot(q.x-f.x,q.z-f.z)||1,s=f.type==1?3:3.8;f.vx=(q.x-f.x)/d*s;f.vz=(q.z-f.z)/d*s}
  else{if(Math.abs(f.x)>AX-1)f.vx=-Math.sign(f.x)*2;if(Math.abs(f.z)>AZ-1)f.vz=-Math.sign(f.z)*2}
  f.x+=f.vx*dt;f.z+=f.vz*dt;
  if(f.type==2){const c=trail.findIndex((q,i)=>i<trail.length-6&&Math.hypot(q.x-f.x,q.z-f.z)<.5);if(c>=0){trail.splice(0,c+1);note(170,.2)}}
  if(Math.hypot(f.x-p.x,f.z-p.z)<f.r+.3)hurt()}
 if(boss){const b=boss,rage=5-b.hp;b.x=Math.sin(t*.18)*7;b.z=-5+Math.sin(t*.3)*3;b.y+=(2.4-b.y)*Math.min(1,dt);
  if((b.time-=dt)<=0){b.open=!b.open;b.time=b.open?7:2.5;if(b.open)note(660,.8)}
  if((b.shoot-=dt)<=0){const n=6+rage;for(let i=0;i<n;i++)addOrb(b.x,b.z,i*TAU/n+t,4);if(rage>=2){const a=Math.atan2(p.z-b.z,p.x-b.x);for(const d of[-.2,.2])addOrb(b.x,b.z,a+d,5.5)}b.shoot=4.2;note(130,.4,.12,'square')}
  if(rage>=4&&(b.wave-=dt)<=0){const m=mesh(ringG,new T.MeshBasicMaterial({color:0xff3050,transparent:true,side:T.DoubleSide}),b.x,.6,b.z);waves.push({x:b.x,z:b.z,r:2,wait:1.2,m});b.wave=8;note(80,1.2,.18,'sawtooth')}
  if(Math.hypot(b.x-p.x,b.z-p.z)<2.2)hurt()}
 orbs=orbs.filter(o=>{o.x+=o.vx*dt;o.z+=o.vz*dt;o.life-=dt;if(Math.hypot(o.x-p.x,o.z-p.z)<.6){hurt();o.life=0}if(o.life>0)return true;scene.remove(o.m);return false});
 waves=waves.filter(w=>{if((w.wait-=dt)<=0)w.r+=7*dt;if(w.wait<=0&&Math.abs(Math.hypot(p.x-w.x,p.z-w.z)-w.r)<.5)hurt();if(w.r<18)return true;scene.remove(w.m);return false});
 if(S=='play'&&(boss?boss.hp<=0:got>=N[2]))win()}

// ---------- presentation ----------
const look=new T.Vector3(),bg=new T.Color(),warm=new T.Color(0xf0a070);
function render(dt){wind.value+=dt;const q=p||{x:0,z:8,dx:0,dz:-1,vx:0,vz:0,inv:0,dash:0,hp:0};
 const dawn=S=='won'?1:night/9+Math.min(1,got/NIGHTS[night][2])*.08;
 bg.setHSL(NIGHTS[night][5],.55,.07+dawn*.08).lerp(warm,Math.max(0,dawn-.4));scene.background.lerp(bg,Math.min(1,dt*2));scene.fog.color.copy(scene.background);hemi.intensity=.55+dawn*.9;stars.material.opacity=1-dawn;
 const y=1.2+Math.sin(t*4+wind.value*3)*.1;fly.position.set(q.x,y,q.z);let d=Math.atan2(q.dx,q.dz)-fly.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));fly.rotation.y+=d*Math.min(1,dt*10);
 fly.rotation.x=Math.hypot(q.vx,q.vz)*.025+(q.dash>0?.4:0);fly.rotation.z=S=='lost'?2.5:-d*.4;wings.forEach((w,i)=>w.rotation.z=(i?1:-1)*(.25+Math.sin(wind.value*55)*.55));
 fly.visible=!(q.inv>0&&S=='play'&&Math.floor(wind.value*12)%2);lampL.position.set(q.x,y+.3,q.z);const mid=trail[trail.length>>1]||q;trailL.position.set(mid.x,1.5,mid.z);trailL.intensity=trail.length/90;
 if(q.dash>0)burst(q.x,q.z,0xffd060,1);buildRibbon();
 for(const f of foes){const s=f.born>0?Math.max(.15,1-f.born*.7):1;f.m.position.set(f.x,1.1+Math.sin(wind.value*3+f.x)*.2,f.z);f.m.scale.setScalar(s);f.m.rotation.y=Math.atan2(q.x-f.x,q.z-f.z);f.ring.rotation.x=wind.value*2}
 for(const o of orbs)o.m.position.set(o.x,1.1,o.z);
 for(const w of waves){w.m.position.set(w.x,.6,w.z);w.m.scale.setScalar(w.r);w.m.material.opacity=w.wait>0?.4+.4*Math.sin(wind.value*30):.9}
 if(boss){const b=boss;b.m.position.set(b.x,b.y,b.z);b.m.lookAt(q.x,1,q.z);b.white.visible=b.iris.visible=b.open;b.lid.visible=!b.open;b.halo.material.color.set(b.shoot<.8?0xff3050:b.open?0xff8ad0:0x7a5cff)}
 for(const f of flowers){f.s=Math.min(1,f.s+dt*1.2);const s=f.s-1;f.g.scale.setScalar(Math.max(.01,1+2.7*s*s*s+1.7*s*s));f.g.rotation.z=Math.sin(wind.value*1.5+f.g.position.x)*.06}
 for(let i=sparks.length-1;i>=0;i--){const s=sparks[i];s.life-=dt;s.v.y-=7*dt;s.s.position.addScaledVector(s.v,dt);s.s.material.opacity=Math.max(0,s.life);if(s.life<=0){scene.remove(s.s);s.s.material.dispose();sparks.splice(i,1)}}
 motes.position.y=Math.sin(wind.value*.6)*.4;
 const k=Math.min(1,dt*3.5),dist=boss?1.3:1;look.x+=(q.x+q.vx*.2-look.x)*k;look.z+=(q.z+q.vz*.2-1-look.z)*k;cam.position.set(look.x,13*dist,look.z+11*dist);cam.lookAt(look.x,0,look.z);
 $('hud').textContent=p&&S!='menu'?`${'♥'.repeat(Math.max(0,p.hp))}   ${boss?'Moon '+'●'.repeat(Math.max(0,boss.hp)):'Night '+(night+1)+': '+Math.min(got,NIGHTS[night][2])+'/'+NIGHTS[night][2]}   Score ${score}${combo>1&&comboT>0?'   Combo x'+combo:''}`:'';
 $('ds').style.opacity=q.cool>0?.35:1;for(const L of leafSets)L.l.count=Math.floor(L.n*(save.low?.4:Math.hypot(L.x-q.x,L.z-q.z)>28?.55:1));
 {const a=fall.geometry.attributes.position;for(let i=0;i<a.count;i++){let y=a.getY(i)-dt*.6;if(y<0)y=7;a.setXYZ(i,a.getX(i)+Math.sin(wind.value+i)*dt*.7,y,a.getZ(i))}a.needsUpdate=true}
 for(const l of shafts){l.material.opacity=.08+dawn*.14+Math.sin(wind.value+l.position.x)*.025+(comboT>5?.15:0)}
 if(water.visible&&!save.low)reflect();
 if(save.low)ren.render(scene,cam);else{const g=GRADE[night],u=post.uniforms;u.tint.value.set(g[0]+dawn*.12,g[1],g[2]-dawn*.1);u.sat.value=g[3];u.blur.value.set(q.dash>0?q.dx*.035:0,q.dash>0?-q.dz*.035:0);
  ren.setRenderTarget(rt);ren.render(scene,cam);ren.setRenderTarget(null);ren.render(postScene,postCam)}
 if(S=='play'&&(padT-=dt)<=0){padT=3;const root=[220,174.6,196,164.8][(t/3|0)%4];for(const m of[1,1.5,2.5])note(root*m,3.2,.015)}}

// ---------- input ----------
const keys={};let drag=null,jx=0,jy=0;
function clearInput(){for(const k in keys)delete keys[k];drag=null;jx=jy=0}
function dash(){if(S=='play'&&p.cool<=0){p.dash=.16;p.cool=G.cd;note(880,.2,.06,'triangle')}}
addEventListener('keydown',e=>{if(e.code=='Escape')pause();if(e.code=='Space'&&S=='play'){e.preventDefault();dash()}keys[e.code]=1});
addEventListener('keyup',e=>delete keys[e.code]);addEventListener('blur',pause);addEventListener('resize',resize);
const cv=$('c');
cv.onpointerdown=e=>{if(!drag){drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId)}};
cv.onpointermove=e=>{if(!drag||drag.id!=e.pointerId)return;jx=(e.clientX-drag.x)/45;jy=(e.clientY-drag.y)/45;const l=Math.hypot(jx,jy);if(l>1){drag.x+=(jx-jx/l)*45;drag.y+=(jy-jy/l)*45;jx/=l;jy/=l}};
cv.onpointerup=cv.onpointercancel=e=>{if(drag&&drag.id==e.pointerId){drag=null;jx=jy=0}};
$('ds').onpointerdown=dash;$('pz').onclick=pause;
const key=(a,b)=>keys[a]||keys[b]?1:0;
quality();home();let prev=performance.now();
requestAnimationFrame(function loop(now){const dt=Math.max(0,Math.min(.033,(now-prev)/1000));prev=now;
 if(S=='play')update(dt,jx+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),jy+key('KeyS','ArrowDown')-key('KeyW','ArrowUp'));
 if(S!='pause')render(dt);requestAnimationFrame(loop)});
