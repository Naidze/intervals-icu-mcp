// Draws the athlete (body.ts) on a canvas with WebGL.
const R = Math.PI / 180;
const VERTEX = `attribute vec3 p,n,c;uniform mat4 m;uniform float s;varying vec3 N,C,W;
void main(){vec3 q=p;if(s>.5)q=vec3(p.x-p.y*.28,.15,p.z-p.y*.22);N=n;C=c;W=q;gl_Position=m*vec4(q,1.);}`;
// s: the shadow pass, everything pressed flat on the floor in one colour.
const FRAGMENT = `precision highp float;varying vec3 N,C,W;uniform vec3 e,f;uniform float s,g;
void main(){if(s>.5){gl_FragColor=vec4(f,1.);return;}
vec3 n=normalize(N),v=normalize(e-W);if(dot(n,v)<0.)n=-n;vec3 l=normalize(vec3(.45,.9,.55)+v*.55);
float d=max(dot(n,l),0.),h=.5+.5*n.y,r=pow(1.-max(dot(n,v),0.),3.),k=pow(max(dot(n,normalize(l+v)),0.),34.);
gl_FragColor=vec4(C*(.34+.24*h+.62*d)+vec3(g)*k+vec3(.16)*r*h,1.);}`;
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};

/** null when the browser has no WebGL. draw(mesh, camera, colours, width, height): the size is in real pixels. */
export function stage(cv) {
  const gl = cv.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) return null;
  const pr = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const q = gl.createShader(type);
    gl.shaderSource(q, src);
    gl.compileShader(q);
    gl.attachShader(pr, q);
  }
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  const buf = {};
  for (const k of ["p", "n", "c"]) {
    buf[k] = gl.createBuffer();
    const l = gl.getAttribLocation(pr, k);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf[k]);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
  }
  const ib = gl.createBuffer(),
    U = {};
  for (const k of ["m", "s", "e", "f", "g"]) U[k] = gl.getUniformLocation(pr, k);
  gl.enable(gl.DEPTH_TEST);
  return (G, cam, C, w, h) => {
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const as = w / h,
      fv = Math.tan(15 * R),
      D = Math.max(cam.h / 2 / fv, cam.w / 2 / (fv * as)) * 1.06 + 30;
    const cy = Math.cos(cam.yaw),
      sy = Math.sin(cam.yaw),
      cp = Math.cos(cam.pitch),
      sp = Math.sin(cam.pitch);
    const z = [sy * cp, sp, cy * cp],
      x = [cy, 0, -sy],
      y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const e = cam.at.map((v, i) => v + z[i] * D),
      dt = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    const view = new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      dt(x),
      dt(y),
      dt(z),
      1,
    ]);
    const n = 20,
      f = 2000,
      proj = new Float32Array([
        1 / (fv * as),
        0,
        0,
        0,
        0,
        1 / fv,
        0,
        0,
        0,
        0,
        (f + n) / (n - f),
        -1,
        0,
        0,
        (2 * f * n) / (n - f),
        0,
      ]);
    for (const k of ["p", "n", "c"]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf[k]);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(G[k]), gl.DYNAMIC_DRAW);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(G.i), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(U.m, false, mul(proj, view));
    gl.uniform3fv(U.e, e);
    gl.uniform1f(U.g, C.gloss);
    gl.uniform3fv(U.f, C.shadow);
    if (cam.pitch > 0.02) {
      gl.uniform1f(U.s, 1);
      gl.drawElements(gl.TRIANGLES, G.i.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.uniform1f(U.s, 0);
    gl.drawElements(gl.TRIANGLES, G.i.length, gl.UNSIGNED_SHORT, 0);
  };
}
