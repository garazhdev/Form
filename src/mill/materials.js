import * as T from 'three'

// Fixed studio reflections keep small brushed details visible at the scale
// of the assembly. The material is cosmetic and independent of CAD color.
export function finish(hex, texture = 'paint', metal = 0.1, cut = '') {
  const uniforms = {
    tint: { value: new T.Color(hex).convertLinearToSRGB() },
    gloss: { value: metal },
    sweep: { value: new T.Vector4() },
    contact: { value: new T.Vector4() },
    halfHeight: { value: 1 },
  }
  return new T.ShaderMaterial({
    uniforms,
    defines: { ['GRAIN_' + texture]: 1, ['CUT_' + (cut || 'none')]: 1 },
    vertexShader: `
      varying vec3 vP;
      varying vec3 vN;
      varying float axial;
      void main(){
        vP=position;
        vN=normalMatrix*normal;
        vec4 pv=modelViewMatrix*vec4(position,1.);
        axial=abs(normal.z);
        gl_Position=projectionMatrix*pv;
      }
    `,
    fragmentShader: `
      varying vec3 vP;
      varying vec3 vN;
      varying float axial;
      uniform vec3 tint;
      uniform float gloss;
      uniform vec4 sweep;
      uniform vec4 contact;
      uniform float halfHeight;
      float hash(vec2 p) {
        vec3 a=fract(vec3(p.xyx)*vec3(.1357,.1731,.1543));
        a+=dot(a,a.yzx+31.13);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p) {
        vec2 f=fract(p), c=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(c),hash(c+vec2(1,0)),f.x),
          mix(hash(c+vec2(0,1)),hash(c+vec2(1,1)),f.x),f.y);
      }
      void main() {
        #ifdef CUT_surface
          // Remove the swept part of a thin allowance, including the
          // circular leading edge of the face cutter and completed rows.
          vec2 d=vP.xy-sweep.xy;
          bool cleared=sweep.w>0.?d.x>0.:d.x<0.;
          if((abs(sweep.w)>1.5?-d.y:d.y)>sweep.z ||
             (abs(d.y)<16. && (cleared || dot(d,d)<256.))) discard;
        #endif
        #ifdef CUT_edge
          float phase=mod(sweep.y-atan(vP.y,vP.x)+6.2831853,6.2831853);
          if(phase<sweep.x || distance(vP.xy,sweep.zw)<6.8) discard;
        #endif
        vec3 N=normalize(vN);
        vec3 R=reflect(vec3(0,0,-1),N);
        float key=max(0.,dot(N,normalize(vec3(-.55,.72,.68))));
        float fill=max(0.,dot(N,normalize(vec3(.7,.25,.28))));
        float spec=pow(max(0.,dot(N,normalize(vec3(-.45,.51,1.)))),30.);
        float rim=pow(1.-abs(N.z),4.);
        float strip=.25*sin(7.*R.x+.8)+.17*sin(17.*R.x)+.17*sin(8.*R.y+1.);
        strip+=.56*smoothstep(.7,.96,sin(10.*R.x+.65));
        float grain=hash(gl_FragCoord.xy)-.5;
        float finish=0.;
        #ifdef GRAIN_brush
          vec2 uv=vec2(vP.x,vP.y+vP.z);
          finish=.034*(noise(uv*vec2(.09,5.))-.5)+.05*(noise(uv*vec2(.035,.76))-.5)+.018*grain;
        #endif
        #ifdef GRAIN_turned
          finish=.062*(noise(vec2(vP.y*8.,atan(vP.z,vP.x)*1.7))-.5)+.024*grain;
        #endif
        #ifdef GRAIN_faced
          float y=mod(vP.y+12.,24.)-12.;
          float arc=sqrt(265.-y*y);
          float trail=sin(5.*(vP.x+arc));
          float band=sin(y*.24+vP.x*.035);
          finish=(.017*trail+.043*band+.03*sin(vP.x*.2+arc*.37)+.024*grain)*axial*(1.-contact.w*.95);
        #endif
        #ifdef GRAIN_wood
          vec2 uv=vec2(vP.x*.04,(vP.y+vP.z)*3.);
          uv.y+=sin(uv.x)*.3;
          finish=(noise(uv)-.5)*.13+.037*grain;
        #endif
        #ifdef GRAIN_mat
          vec2 v=abs(fract(vP.xy/8.+.5)-.5);
          finish=(1.-smoothstep(.004,.022,min(v.x,v.y)))*.068+.015*grain;
        #endif
        float lighting=.55+.38*key+.27*fill;
        vec3 c=tint*(lighting+gloss*strip*.48)+gloss*(spec*.27+rim*.14)+finish;
        #ifdef GRAIN_faced
          float z=clamp(vP.z/halfHeight,-1.,1.);
          float side=.80+.075*z+.06*sin(R.x*7.)+.09*pow(abs(z),5.);
          c*=mix(side,1.,axial);
          c*=1.-contact.w*.06;
        #endif
        float ao=1.-smoothstep(3.,29.,length(vP.xy-contact.xy));
        c*=1.-contact.z*ao*.34;
        gl_FragColor=vec4(c,1.);
      }
    `,
  })
}

export function metalKit() {
  return {
    iron: finish(0x76777b, 'brush', 0.42),
    blue: finish(0x375879, 'paint', 0.28),
    steel: finish(0xbbbcc1, 'brush', 0.57),
    spun: finish(0xbec0c4, 'turned', 0.93),
    dark: finish(0x28292f, 'turned', 0.35),
    black: finish(0x15171a, 'paint', 0.08),
    white: finish(0xebeae5),
    plastic: finish(0x1958a9, 'paint', 0.2),
    orange: finish(0xee6218, 'paint', 0.18),
    gold: finish(0xe9ad34, 'paint', 0.58),
    alloy: finish(0xc5c8cf, 'faced', 0.19),
    wood: finish(0xe4ba84, 'wood', 0.15),
    mat: finish(0x708a83, 'mat', 0.1),
  }
}
