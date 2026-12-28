// Moteur d'image (WebGL2) : agrandissement qui suit les contours (d'après AMD FSR 1, licence MIT),
// netteté, et calcul du mouvement entre deux images pour créer les images intermédiaires.
class Moteur {
  constructor() {
    this.toile = document.createElement('canvas');
    const g = this.g = this.toile.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!g) throw new Error('Ce navigateur ne permet pas le traitement d’image (WebGL 2 manquant).');
    this.max = Math.min(g.getParameter(g.MAX_TEXTURE_SIZE), g.getParameter(g.MAX_RENDERBUFFER_SIZE), ...g.getParameter(g.MAX_VIEWPORT_DIMS));
    this.fluide = !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'));
    g.bindVertexArray(g.createVertexArray());
    this.tex = {}; this.fbo = g.createFramebuffer(); this.prog = {};
  }
  p(nom) {
    if (this.prog[nom]) return this.prog[nom];
    const g = this.g, pr = g.createProgram(), sh = (t, s) => {
      const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o);
      if (!g.getShaderParameter(o, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(nom + ' : ' + g.getShaderInfoLog(o));
      g.attachShader(pr, o);
    };
    sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}');
    sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;precision highp sampler2D;\nuniform vec2 dst;uniform float inv;out vec4 o;\nvec2 pos(){vec2 p=gl_FragCoord.xy;if(inv>.5)p.y=dst.y-p.y;return p;}\n' + SHADERS[nom]);
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(pr));
    return this.prog[nom] = { pr, u: {} };
  }
  t(nom, w, h, flot) {
    const g = this.g; let t = this.tex[nom];
    if (t && t.w === w && t.h === h) return t;
    if (t) g.deleteTexture(t.id);
    t = this.tex[nom] = { id: g.createTexture(), w, h };
    g.bindTexture(g.TEXTURE_2D, t.id);
    g.texStorage2D(g.TEXTURE_2D, nom === 'inter' || nom === 'style' || nom === 'A' || nom === 'B' ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, flot ? g.RGBA16F : g.RGBA8, w, h);
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    return t;
  }
  passe(nom, cible, w, h, textures, u = {}) {
    const g = this.g, P = this.p(nom);
    const loc = k => k in P.u ? P.u[k] : P.u[k] = g.getUniformLocation(P.pr, k);
    g.useProgram(P.pr);
    g.bindFramebuffer(g.FRAMEBUFFER, cible ? this.fbo : null);
    if (cible) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, cible.id, 0);
    g.viewport(0, 0, w, h);
    let i = 0;
    for (const k in textures) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, textures[k].id); g.uniform1i(loc(k), i++); }
    g.uniform2f(loc('dst'), w, h); g.uniform1f(loc('inv'), cible ? 0 : 1);
    for (const k in u) Array.isArray(u[k]) ? g.uniform2f(loc(k), ...u[k]) : g.uniform1f(loc(k), u[k]);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  // B devient A, la nouvelle image devient B
  charge(img, w, h) {
    const g = this.g, a = this.tex.A; this.tex.A = this.tex.B; this.tex.B = a;
    const t = this.t('B', w, h);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t.id);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, img);
    this.flotPret = false; t.mip = false;
  }
  // mouvement entre A et B, du plus grossier au plus fin
  mouvement() {
    if (this.flotPret) return this.coupe;
    const g = this.g, { A, B } = this.tex, r = Math.min(1, 480 / Math.max(A.w, A.h)), n = [];
    let w = Math.max(8, Math.round(A.w * r)), h = Math.max(8, Math.round(A.h * r));
    for (let k = 0; k < 6; k++) {
      n.push([w, h]);
      for (const s of ['A', 'B']) {
        const src = k ? this.tex['l' + s + (k - 1)] : this.tex[s];
        this.passe('luma', this.t('l' + s + k, w, h), w, h, { S: src }, { prem: k ? 0 : 1 });
      }
      if (Math.min(w, h) < 20) break;
      w = Math.ceil(w / 2); h = Math.ceil(h / 2);
    }
    let prev = null, bas = 0;
    const etape = (k, pas) => {
      const [w, h] = n[k], c = this.t('f' + k + (bas ^= 1), w, h, true);
      this.passe('flot', c, w, h, { A: this.tex['lA' + k], B: this.tex['lB' + k], F: prev || this.tex['lA' + k] }, { pas, a: prev ? 1 : 0, pt: prev ? [1 / prev.w, 1 / prev.h] : [0, 0] });
      prev = c;
    };
    for (let k = n.length - 1; k >= 0; k--) {
      if (k === n.length - 1) { etape(k, 2); etape(k, 1); etape(k, 1); }
      etape(k, 1); etape(k, .5);
      if (k < 2) etape(k, .25);
    }
    const m = this.t('flot', prev.w, prev.h, true);
    this.passe('mediane', m, m.w, m.h, { F: prev });
    const c = this.t('cout', 8, 8); this.passe('cout', c, 8, 8, { F: m });
    const px = new Uint8Array(256); g.readPixels(0, 0, 8, 8, g.RGBA, g.UNSIGNED_BYTE, px);
    let s = 0; for (let i = 0; i < 256; i += 4) s += px[i];
    this.ecart = s / 64 / 255; this.coupe = this.ecart > .11; // changement de plan : on ne mélange pas
    this.flotPret = true; return this.coupe;
  }
  // retouche « édit » : grain lissé, relief local, ombres ouvertes, couleurs vives
  retouche(src, force, reel = 0) {
    const k = Math.min(1, 200 / Math.max(src.w, src.h)), w = Math.max(8, Math.round(src.w * k)), h = Math.max(8, Math.round(src.h * k));
    const a = this.t('base0', w, h), b = this.t('base1', w, h), s = this.t('style', src.w, src.h);
    this.passe('luma', this.t('moyen', w * 2, h * 2), w * 2, h * 2, { S: src }, { prem: 1 });
    this.passe('luma', a, w, h, { S: this.tex.moyen }, { prem: 0 });
    this.passe('base', b, w, h, { S: a });
    this.passe('style', s, src.w, src.h, { S: src, M: b }, { force, reel: reel > 0 ? 1 : 0, bas: [w, h] });
    s.mip = false; return s;
  }
  // t entre 0 (image A) et 1 (image B) ; dessine sur this.toile en W×H
  rend(W, H, t, nettete, style = 0, grain = 0) {
    const g = this.g;
    let src = t < .5 ? this.tex.A : this.tex.B;
    if (t > .001 && t < .999 && !this.mouvement()) {
      const { A, B } = this.tex; src = this.t('inter', A.w, A.h); src.mip = false;
      this.passe('intermediaire', src, A.w, A.h, { A, B, F: this.tex.flot }, { t });
    }
    if (style > 0) src = this.retouche(src, style, grain);
    if (this.toile.width !== W || this.toile.height !== H) {
      this.toile.width = W; this.toile.height = H;
      if (g.drawingBufferWidth !== W || g.drawingBufferHeight !== H) throw new Error('TAILLE');
    }
    const r = W / src.w, net = nettete > 0 || grain > 0;
    const c = net ? this.t('grand', W, H) : null;
    if (r > 1.001) this.passe('agrandir', c, W, H, { S: src }, { src: [src.w, src.h] });
    else {
      if (r < .999 && !src.mip) { g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, src.id); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); src.mip = true; }
      this.passe('reduire', c, W, H, { S: src }, { lod: Math.max(0, -Math.log2(r)) });
      if (r < .999) { g.bindTexture(g.TEXTURE_2D, src.id); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); }
    }
    if (net) this.passe('nettete', null, W, H, { S: c }, { force: nettete * (grain > 0 ? .8 : 1), ray: Math.max(1, r * .5), grain, unite: Math.max(1, Math.max(W, H) / 3200) });
    const e = g.getError(); if (g.isContextLost() || e === g.OUT_OF_MEMORY) throw new Error('MEMOIRE');
  }
  libere() { const g = this.g; for (const k in this.tex) if (this.tex[k]) g.deleteTexture(this.tex[k].id); this.tex = {}; this.toile.width = this.toile.height = 1; g.getExtension('WEBGL_lose_context')?.loseContext(); }
}
const SHADERS = {
  luma: `uniform sampler2D S;uniform float prem;
void main(){vec2 c=pos()/dst,e=1./dst;vec3 s=vec3(0);for(int y=0;y<4;y++)for(int x=0;x<4;x++)s+=textureLod(S,c+(vec2(x,y)-1.5)*.25*e,0.).rgb;s/=16.;
o=vec4(vec3(prem>.5?dot(s,vec3(.299,.587,.114)):s.r),1);}`,
  // recherche symétrique : le point p au milieu vient de p-v/2 dans A et va en p+v/2 dans B
  flot: `uniform sampler2D A,B,F;uniform float pas,a;uniform vec2 pt;
float K(vec2 p,vec2 v){vec2 e=1./dst;float s=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){if(((x+y)&1)!=0)continue;vec2 q=p+vec2(x,y)*e;s+=abs(textureLod(A,q-v*.5,0.).r-textureLod(B,q+v*.5,0.).r);}return s/13.;}
void main(){vec2 p=pos()/dst,m=vec2(0),v;float c=K(p,m)+.0006,k;
if(a>.5){vec2 d[5]=vec2[5](vec2(0),vec2(1.,0),vec2(-1.,0),vec2(0,1.),vec2(0,-1.));for(int i=0;i<5;i++){v=textureLod(F,p+d[i]*1.5*pt,0.).xy;k=K(p,v)+(i>0?.001:0.);if(k<c){c=k;m=v;}}}
vec2 b=m;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){if(x==0&&y==0)continue;v=b+vec2(x,y)*pas/dst*2.;k=K(p,v)+.0012;if(k<c){c=k;m=v;}}
o=vec4(m,c,1);}`,
  mediane: `uniform sampler2D F;
void main(){ivec2 p=ivec2(gl_FragCoord.xy),z=ivec2(dst)-1;vec3 f[9];int n=0;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)f[n++]=texelFetch(F,clamp(p+ivec2(x,y),ivec2(0),z),0).xyz;
float b=1e9;vec3 r=f[4];for(int i=0;i<9;i++){float s=0.;for(int j=0;j<9;j++)s+=length((f[i].xy-f[j].xy)*dst);if(s<b){b=s;r=f[i];}}o=vec4(r.xy,f[4].z,1);}`,
  cout: `uniform sampler2D F;void main(){float s=0.;for(int y=0;y<6;y++)for(int x=0;x<6;x++)s+=textureLod(F,(floor(gl_FragCoord.xy)+(vec2(x,y)+.5)/6.)/dst,0.).z;o=vec4(s/36.);}`,
  intermediaire: `uniform sampler2D A,B,F;uniform float t;
float dedans(vec2 q){vec2 s=step(vec2(0),q)*step(q,vec2(1));return s.x*s.y;}
void main(){vec2 p=pos()/dst,v=textureLod(F,p,0.).xy;v=textureLod(F,p+(.5-t)*v,0.).xy;v=textureLod(F,p+(.5-t)*v,0.).xy;
vec2 qa=p-t*v,qb=p+(1.-t)*v;vec3 a=textureLod(A,qa,0.).rgb,b=textureLod(B,qb,0.).rgb;
float wa=(1.-t)*dedans(qa)+1e-4,wb=t*dedans(qb)+1e-4;vec3 c=(a*wa+b*wb)/(wa+wb);
vec3 a0=textureLod(A,p,0.).rgb,b0=textureLod(B,p,0.).rgb,d=abs(a-b),d0=abs(a0-b0);
float w=smoothstep(.02,.12,max(d.r,max(d.g,d.b))-max(d0.r,max(d0.g,d0.b)));
o=vec4(mix(c,mix(a0,b0,t),w),1);}`,
  base: `uniform sampler2D S;
void main(){vec2 p=pos()/dst;float c=textureLod(S,p,0.).r,s=0.,n=0.;for(int y=-4;y<=4;y++)for(int x=-4;x<=4;x++){vec2 d=vec2(x,y);float v=textureLod(S,p+d*2./dst,0.).r,e=(v-c)/.16,w=exp(-dot(d,d)/14.-e*e);s+=v*w;n+=w;}o=vec4(vec3(s/n),1);}`,
  style: `uniform sampler2D S,M;uniform float force,reel;uniform vec2 bas;
const vec3 Y=vec3(.299,.587,.114);
void main(){vec2 p=pos()/dst,e=max(1.,max(dst.x,dst.y)/1600.)/dst;vec3 c=textureLod(S,p,0.).rgb,a=vec3(0);float n=0.,yc=dot(c,Y);
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec3 v=textureLod(S,p+vec2(x,y)*e,0.).rgb,d=(v-c)/.075;float w=exp(-float(x*x+y*y)/5.-dot(d,d));a+=v*w;n+=w;}
c=mix(c,a/n,.75*min(force,1.)*(1.-reel));float l=dot(c,Y);
vec2 q=p*bas-.5,f=floor(q);q-=f;float b=0.;n=0.;for(int j=0;j<2;j++)for(int i=0;i<2;i++){float v=textureLod(M,(f+vec2(i,j)+.5)/bas,0.).r,d=(v-l)/.2,w=(i==0?1.-q.x:q.x)*(j==0?1.-q.y:q.y)*(exp(-d*d)+.02);b+=v*w;n+=w;}b/=n;
float D=l-b,B=b+force*(.34*b*(1.-b)*(1.-b)-.30*b*b*b*(1.-b)-.02);
D*=1.+force*(.95-.5*reel)*(1.-smoothstep(.1,.35,abs(D)));
float L=clamp(B+D,0.,1.);L=mix(L,L*L*(3.-2.*L),.22*force);
c*=clamp(L/max(l,.02),.3,2.2);
float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/max(mx,.02),g=dot(c,Y);
float peau=smoothstep(.0,.12,c.r-c.g)*smoothstep(-.02,.06,c.g-c.b);
c=mix(vec3(g),c,1.+force*(.55-.3*peau)*(1.-.35*reel)*(1.-sat*.7));
o=vec4(clamp(c,0.,1.),1);}`,
  reduire: `uniform sampler2D S;uniform float lod;void main(){o=vec4(textureLod(S,pos()/dst,lod).rgb,1);}`,
  agrandir: `uniform sampler2D S;uniform vec2 src;
vec3 T(vec2 f,float x,float y){return texelFetch(S,ivec2(clamp(f+vec2(x,y),vec2(0),src-1.)),0).rgb;}
float L(vec3 c){return c.b*.5+(c.r*.5+c.g);}
void Z(inout vec2 dir,inout float len,float w,float lA,float lB,float lC,float lD,float lE){
float dx=lD-lB,l=clamp(abs(dx)/max(max(abs(lD-lC),abs(lC-lB)),1e-5),0.,1.);dir.x+=dx*w;len+=l*l*w;
float dy=lE-lA;l=clamp(abs(dy)/max(max(abs(lE-lC),abs(lC-lA)),1e-5),0.,1.);dir.y+=dy*w;len+=l*l*w;}
void P(inout vec3 aC,inout float aW,vec2 of,vec2 dir,vec2 l2,float lob,float clp,vec3 c){
vec2 v=vec2(dot(of,dir),dot(of,vec2(-dir.y,dir.x)))*l2;float d=min(dot(v,v),clp),wB=.4*d-1.,wA=lob*d-1.;wB*=wB;wA*=wA;wB=1.5625*wB-.5625;float w=wB*wA;aC+=c*w;aW+=w;}
void main(){vec2 pp=pos()/dst*src-.5,f=floor(pp);pp-=f;
vec3 b=T(f,0.,-1.),c=T(f,1.,-1.),e=T(f,-1.,0.),F=T(f,0.,0.),g=T(f,1.,0.),h=T(f,2.,0.),i=T(f,-1.,1.),j=T(f,0.,1.),k=T(f,1.,1.),l=T(f,2.,1.),n=T(f,0.,2.),q=T(f,1.,2.);
float lb=L(b),lc=L(c),le=L(e),lf=L(F),lg=L(g),lh=L(h),li=L(i),lj=L(j),lk=L(k),ll=L(l),ln=L(n),lq=L(q);
vec2 dir=vec2(0);float len=0.;
Z(dir,len,(1.-pp.x)*(1.-pp.y),lb,le,lf,lg,lj);Z(dir,len,pp.x*(1.-pp.y),lc,lf,lg,lh,lk);Z(dir,len,(1.-pp.x)*pp.y,lf,li,lj,lk,ln);Z(dir,len,pp.x*pp.y,lg,lj,lk,ll,lq);
float dR=dot(dir,dir);dir=dR<1./32768.?vec2(1,0):dir/sqrt(dR);len=len*.5;len*=len;
float st=1./max(abs(dir.x),abs(dir.y));vec2 l2=vec2(1.+(st-1.)*len,1.-.5*len);float lob=.5+(.21-.5)*len,clp=1./lob;
vec3 aC=vec3(0);float aW=0.;
P(aC,aW,vec2(0,-1)-pp,dir,l2,lob,clp,b);P(aC,aW,vec2(1,-1)-pp,dir,l2,lob,clp,c);P(aC,aW,vec2(-1,1)-pp,dir,l2,lob,clp,i);P(aC,aW,vec2(0,1)-pp,dir,l2,lob,clp,j);
P(aC,aW,vec2(0,0)-pp,dir,l2,lob,clp,F);P(aC,aW,vec2(-1,0)-pp,dir,l2,lob,clp,e);P(aC,aW,vec2(1,1)-pp,dir,l2,lob,clp,k);P(aC,aW,vec2(2,1)-pp,dir,l2,lob,clp,l);
P(aC,aW,vec2(2,0)-pp,dir,l2,lob,clp,h);P(aC,aW,vec2(1,0)-pp,dir,l2,lob,clp,g);P(aC,aW,vec2(1,2)-pp,dir,l2,lob,clp,q);P(aC,aW,vec2(0,2)-pp,dir,l2,lob,clp,n);
o=vec4(clamp(aC/aW,min(min(F,g),min(j,k)),max(max(F,g),max(j,k))),1);}`,
  nettete: `uniform sampler2D S;uniform float force,ray,grain,unite;
float H(ivec2 p,uint s){uvec2 q=uvec2(p+4096)*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y^(s*2798796415u))*1597334673u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n>>8)/16777215.;}
float N(vec2 p,uint s){vec2 f=floor(p),u=p-f;u*=u*(3.-2.*u);ivec2 i=ivec2(f);return mix(mix(H(i,s),H(i+ivec2(1,0),s),u.x),mix(H(i+ivec2(0,1),s),H(i+ivec2(1,1),s),u.x),u.y)*2.-1.;}
// ce que laisse un vrai capteur : un grain plus présent dans les tons moyens, et une peau qui n'est jamais lisse
vec3 matiere(vec3 c,vec2 p){p=mat2(.866,.5,-.5,.866)*p/unite;float l=dot(c,vec3(.299,.587,.114)),t=.35+2.6*l*(1.-l);
float peau=smoothstep(.02,.14,c.r-c.g)*smoothstep(-.02,.06,c.g-c.b)*smoothstep(.25,.5,l);
float g=N(p*.9,1u)*.55+N(p*.42,2u)*.5+N(p*.19,3u)*.22,pore=N(p*.27,4u)*.6+N(p*.13,5u)*.5;
vec3 k=vec3(N(p*.4,6u),N(p*.4,7u),N(p*.4,8u));
return clamp(c+grain*t*(g*.075+pore*peau*.03+(k-dot(k,vec3(.333)))*.018),0.,1.);}
void main(){vec2 p=pos(),r=vec2(ray,0);vec3 e=textureLod(S,p/dst,0.).rgb,b=textureLod(S,(p-r.yx)/dst,0.).rgb,d=textureLod(S,(p-r)/dst,0.).rgb,f=textureLod(S,(p+r)/dst,0.).rgb,h=textureLod(S,(p+r.yx)/dst,0.).rgb;
vec3 mn=min(min(b,d),min(f,h)),mx=max(max(b,d),max(f,h)),lo=min(mn,e)/max(4.*mx,vec3(1e-4)),hi=(1.-max(mx,e))/min(4.*mn-4.,vec3(-1e-4)),l=max(-lo,hi);
float k=max(-.1875,min(max(l.r,max(l.g,l.b)),0.))*force;vec3 z=(k*(b+d+f+h)+e)/(4.*k+1.);o=vec4(grain>0.?matiere(z,p):z,1);}`,
};
