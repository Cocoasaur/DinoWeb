import{r as e,t}from"./vendor-Dj7xOyAF.js";import{C as n,D as r,E as i,O as a,S as o,T as s,d as c,k as l,w as u,x as d}from"./index-C1CnQ7s_.js";import{r as f}from"./motion-B9wVkd25.js";var p=e();function m(e,{disabled:t=!1}={}){(0,p.useEffect)(()=>{let n=e.current;if(!n||t||!window.matchMedia(`(hover: hover) and (pointer: fine) and (min-width: 768px)`).matches)return;let r=[],i=()=>{r=[...n.querySelectorAll(`[data-depth]`)].map(e=>{let[t=0,n=0]=e.dataset.depth.split(/\s+/).map(Number);return{el:e,x:t,y:n}})};i();let a={x:0,y:0},o=``,s=()=>{let e=`${a.x.toFixed(3)},${a.y.toFixed(3)}`;if(e!==o){o=e;for(let{el:e,x:t,y:n}of r)e.style.translate=`${(-a.x*t).toFixed(2)}px ${(-a.y*n).toFixed(2)}px`}},c=f.quickTo(a,`x`,{duration:.7,ease:`power3.out`,onUpdate:s}),l=f.quickTo(a,`y`,{duration:.7,ease:`power3.out`,onUpdate:s}),u=e=>{c(e.clientX/window.innerWidth*2-1),l(e.clientY/window.innerHeight*2-1)},d=new MutationObserver(()=>{i(),o=``,s()});return d.observe(n,{childList:!0,subtree:!0}),window.addEventListener(`pointermove`,u,{passive:!0}),()=>{window.removeEventListener(`pointermove`,u),d.disconnect(),f.killTweensOf(a);for(let{el:e}of r)e.style.translate=``}},[e,t])}var h=t(),g=.16;function _(e){let t=e.getBoundingClientRect(),n=0,r=0;for(let t=e;t&&!t.hasAttribute?.(`data-lens-frame`);t=t.parentElement){let e=getComputedStyle(t).translate;if(!e||e===`none`)continue;let[i=0,a=0]=e.split(` `).map(e=>parseFloat(e)||0);n+=i,r+=a}return{left:t.left-n,top:t.top-r,width:t.width,height:t.height}}function v(e){if(typeof Image>`u`)return null;let t=new Image;return t.src=e,t.naturalWidth?t.naturalWidth/t.naturalHeight:null}var y=`
attribute vec2 a;
varying vec2 vScreen;
uniform vec4 uCanvas; // the canvas on screen: left, top, width, height (px)
void main() {
  vec2 unit = a * 0.5 + 0.5;
  vScreen = uCanvas.xy + vec2(unit.x, 1.0 - unit.y) * uCanvas.zw;
  gl_Position = vec4(a, 0.0, 1.0);
}`,b=`
precision highp float;
varying vec2 vScreen;
uniform vec2 uView;   // the screen: width, height (px)
uniform vec4 uBox;    // the picture's flat box: left, top, width, height (px)
uniform vec2 uK;      // K, FIT
uniform vec2 uAspect; // the screen's proportions, scaled to a diagonal of √2
uniform float uAmount;
uniform float uTaps;  // the fringe's samples each side (0: no fringe)
uniform sampler2D uImage;
${s}
const float FRINGE_TAPS = ${3 .toFixed(1)};
const float FRINGE_MIN_PX = ${n.toFixed(4)};

vec4 look(vec2 s) {
  vec2 half_ = uView * 0.5;
  vec2 n = (s - half_) / half_ * uAspect;
  float r2 = dot(n, n);
  float f = 1.0 + uAmount * ((1.0 + uK.x * r2) * uK.y - 1.0);
  vec2 c = half_ + (s - half_) * f;
  vec2 uv = (c - uBox.xy) / uBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(uImage, uv);
}

void main() {
  vec4 here = look(vScreen);
  vec2 o = uTaps > 0.0 ? fringeAt(vScreen) : vec2(0.0);
  float reach = length(o);
  if (reach < FRINGE_MIN_PX) { gl_FragColor = here; return; }
  float taps = clamp(ceil(reach), 1.0, uTaps);
  vec2 red = vec2(0.0);  // colour × coverage, coverage
  vec2 blue = vec2(0.0);
  float wr = 0.0;
  float wb = 0.0;
  for (int k = 0; k <= int(4.0 * FRINGE_TAPS); k++) {
    float t = (float(k) - 2.0 * FRINGE_TAPS) / taps;
    if (abs(t) > 2.0) continue;
    vec4 c = look(vScreen + o * t);
    float r = max(0.0, 1.0 - abs(t - 1.0)); // red: from further out
    float b = max(0.0, 1.0 - abs(t + 1.0)); // blue: from further in
    red += vec2(c.r * c.a, c.a) * r;
    blue += vec2(c.b * c.a, c.a) * b;
    wr += r;
    wb += b;
  }
  red /= max(wr, 1e-4);
  blue /= max(wb, 1e-4);
  // (Mixed in by EDGE_FRINGE_ALPHA, from the plain picture.)
  red = mix(vec2(here.r * here.a, here.a), red, uBandShape.z);
  blue = mix(vec2(here.b * here.a, here.a), blue, uBandShape.z);
  float a = max(here.a, max(red.y, blue.y));
  if (a <= 0.0) { gl_FragColor = vec4(0.0); return; }
  gl_FragColor = vec4(vec3(red.x, here.g * here.a, blue.x) / a, a);
}`;function x(e){let t=(t,n)=>{let r=e.createShader(t);return e.shaderSource(r,n),e.compileShader(r),r},n=e.createProgram();return e.attachShader(n,t(e.VERTEX_SHADER,y)),e.attachShader(n,t(e.FRAGMENT_SHADER,b)),e.linkProgram(n),e.getProgramParameter(n,e.LINK_STATUS)?n:null}var S;function C(){if(S!==void 0)return S;S=null;let e=document.createElement(`canvas`),t=e.getContext(`webgl2`,{premultipliedAlpha:!1,antialias:!1,preserveDrawingBuffer:!0})||e.getContext(`webgl`,{premultipliedAlpha:!1,antialias:!1,preserveDrawingBuffer:!0}),n=t&&x(t);if(!n)return S;let s=typeof WebGL2RenderingContext<`u`&&t instanceof WebGL2RenderingContext;t.useProgram(n);let c=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,c),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),t.STATIC_DRAW);let l=t.getAttribLocation(n,`a`);t.enableVertexAttribArray(l),t.vertexAttribPointer(l,2,t.FLOAT,!1,0,0);let f=e=>t.getUniformLocation(n,e);t.uniform2f(f(`uK`),i,u),t.uniform1i(f(`uImage`),0),t.uniform1i(f(`uEdge`),1);let p=t.createTexture(),m=null,h=new Map,g=e=>{let n=e.currentSrc;if(h.has(n))return h.get(n);if(h.size>8){let[e,n]=h.entries().next().value;t.deleteTexture(n),h.delete(e)}let r=t.createTexture();return t.bindTexture(t.TEXTURE_2D,r),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,s?t.LINEAR_MIPMAP_LINEAR:t.LINEAR),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,e),s&&t.generateMipmap(t.TEXTURE_2D),h.set(n,r),r};return S={draw({img:n,box:i,canvas:s,view:c,amount:l,width:u,height:h,band:_}){return(e.width!==u||e.height!==h)&&(e.width=u,e.height=h),t.viewport(0,0,u,h),t.bindTexture(t.TEXTURE_2D,g(n)),t.uniform1f(f(`uAmount`),l),t.uniform2f(f(`uAspect`),...d(c[0],c[1])),t.uniform4f(f(`uCanvas`),s.left,s.top,s.width,s.height),t.uniform4f(f(`uBox`),i.left,i.top,i.width,i.height),t.uniform2f(f(`uView`),c[0],c[1]),t.uniform1f(f(`uTaps`),_?a()?2:3:0),_&&(m!==_.table&&(m=_.table,t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,p),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.NEAREST),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,_.table.length,1,0,t.RGBA,t.UNSIGNED_BYTE,r(_)),t.activeTexture(t.TEXTURE0)),t.uniform4f(f(`uBand`),_.cx,_.cy,_.depth,_.max),t.uniform3f(f(`uBandShape`),_.power,_.most,o)),t.clearColor(0,0,0,0),t.clear(t.COLOR_BUFFER_BIT),t.drawArrays(t.TRIANGLE_STRIP,0,4),e}},S}function w({src:e,alt:t,ratio:n=1.6,className:r=``,style:i,ref:a,...o}){let[s,u]=(0,p.useState)(()=>({src:e,ratio:v(e)})),d=(s.src===e?s.ratio:v(e))??n,f=l(),m=(0,p.useRef)(null),y=(0,p.useRef)(null),b=(0,p.useRef)(null),[x,S]=(0,p.useState)(!1);return(0,p.useEffect)(()=>{let e=y.current,t=m.current,n=f?null:C();if(!n||!e)return;let r=e.getContext(`2d`),i=Number(t.closest(`[data-lens-frame]`)?.dataset.lensAmount??1),a=``,o=0,s=!0,l=()=>{o=0;let l=b.current;if(!s||!l?.complete||!l.naturalWidth)return;let u=_(t),d=u.width*g,f=u.height*g,p={left:u.left-d,top:u.top-f,width:u.width+d*2,height:u.height+f*2},m=window.innerWidth,h=window.innerHeight,v=t.closest(`[data-mode]`)?.dataset.mode??`board`,y=t.closest(`[data-lens-sharp]`)?{band:null,key:`sharp`}:c({left:0,top:0,width:m,height:h},v,1),x=`${Math.round(u.left)},${Math.round(u.top)},${Math.round(u.width)},${Math.round(u.height)},${m},${h},${l.currentSrc},${y.key}`;if(x===a)return;a=x;let C=Math.min(Math.min(window.devicePixelRatio||1,2),Math.sqrt(12e6/Math.max(1,p.width*p.height))),w=Math.max(1,Math.round(p.width*C)),T=Math.max(1,Math.round(p.height*C));(e.width!==w||e.height!==T)&&(e.width=w,e.height=T);let E=n.draw({img:l,box:u,canvas:p,view:[m,h],amount:Number.isFinite(i)?i:1,width:w,height:T,band:y.band});r.clearRect(0,0,w,T),r.drawImage(E,0,0),e.dataset.drawnTop=Math.round(u.top),e.dataset.drawnSrc=l.currentSrc||l.src,S(!0),t.dispatchEvent(new CustomEvent(`bent:drawn`,{detail:{src:l.currentSrc||l.src}}))},u=()=>{o||(o=requestAnimationFrame(l))},d=b.current;d.addEventListener(`load`,u);let p=new IntersectionObserver(([e])=>{s=e.isIntersecting,s&&u()});p.observe(t);let h=new ResizeObserver(u);h.observe(t),window.addEventListener(`resize`,u),document.addEventListener(`lens:measure`,u),document.addEventListener(`scroll`,u,{capture:!0,passive:!0});let v=window.setTimeout(()=>{a=``,u()},900);return u(),()=>{cancelAnimationFrame(o),window.clearTimeout(v),d.removeEventListener(`load`,u),h.disconnect(),p.disconnect(),window.removeEventListener(`resize`,u),document.removeEventListener(`lens:measure`,u),document.removeEventListener(`scroll`,u,{capture:!0})}},[f]),(0,h.jsxs)(`span`,{ref:e=>{m.current=e,typeof a==`function`?a(e):a&&(a.current=e)},className:`bent${x&&!f?` is-bent`:``} ${r}`,style:{...i,"--ratio":d,"--reach":g},...o,children:[(0,h.jsx)(`img`,{ref:b,className:`bent__source`,src:e,alt:t,draggable:!1,onLoad:t=>u({src:e,ratio:t.currentTarget.naturalWidth/t.currentTarget.naturalHeight})}),!f&&(0,h.jsx)(`canvas`,{ref:y,className:`bent__canvas`,"aria-hidden":`true`})]})}export{m as n,w as t};