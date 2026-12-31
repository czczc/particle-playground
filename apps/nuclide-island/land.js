// Nuclide Island: the picture of the land and the water, in WebGL 2. One box per nuclide, drawn from a list, and a plane of
// water. The sun and the shade between the boxes are worked out once, into a texture, and again when the island is cut.
// Nothing here moves by itself: app.js asks for a picture when something has changed.
//   const land = LAND(canvas, { W, H, high, cols }); null without WebGL 2
//   high: the height of each cell of the ground (W × H, -5 where there is no box); cols: its colour, linear, 0 to 1
//   land.cut(a, high): only the boxes whose cell numbers add up to a or more; high: the heights with the others gone
//   land.paint(lens, w, h, away): lens { eye, r, u, f, k, s, g }, s: the picture's stretch upwards, g: how far the land has risen, 0 to 1, the picture's size in CSS pixels, the distance to what is looked at
window.LAND = function (view, of) {
'use strict';
const { W: GW, H: GH, high: HT, cols } = of;
const TOP = Math.max(...HT), cells = [...HT.keys()].filter((i) => HT[i] > 0), inst = new Float32Array(cells.length * 6);
cells.forEach((i, k) => inst.set([i % GW, Math.floor(i / GW), HT[i], cols[i * 3], cols[i * 3 + 1], cols[i * 3 + 2]], k * 6));
const MARCH = `
uniform highp sampler2D ht; const vec2 G = vec2(${GW}., ${GH}.); const vec3 SUN = normalize(vec3(-.62, -.42, .78)); const float TOPH = ${TOP.toFixed(2)};
uniform float grow;
float H(ivec2 c) { if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ivec2(G)))) return -5.; float h = texelFetch(ht, c, 0).r; return h > 0. ? h * grow : h; }
bool march(vec3 p, vec3 d, int most, out ivec2 cell, out float t, out int face) {
  ivec2 c = ivec2(floor(p.xy)), st = ivec2(sign(d.xy)); vec2 inv = 1. / max(abs(d.xy), 1e-6), nx = (vec2(c) + max(vec2(st), 0.) - p.xy) * vec2(st) * inv; t = 0.; face = 0;
  for (int i = 0; i < most; i++) { float h = H(c), te = min(nx.x, nx.y), z = p.z + d.z * t; if (i > 0 && h > 0. && z <= h) { cell = c; return true; }
    if (z > TOPH) return false; t = te; if (nx.x < nx.y) { c.x += st.x; nx.x += inv.x; face = 1; } else { c.y += st.y; nx.y += inv.y; face = 2; } }
  return false; }`;
const LIGHT = `#version 300 es
precision highp float; ${MARCH} in vec2 uv; out vec4 o;
void main() { vec2 q = uv * G; ivec2 c = ivec2(floor(q)), k; float h = max(H(c), 0.), t, l = 0., a = 0.; int f;
  for (int i = 0; i < 9; i++) { vec2 j = (vec2(float(i % 3), float(i / 3)) - 1.) * .035; l += march(vec3(q, h + .004), normalize(SUN + vec3(j.x, -j.x, j.y)), 60, k, t, f) ? 0. : 1.; }
  for (int y = -3; y < 4; y++) for (int x = -3; x < 4; x++) { if (x == 0 && y == 0) continue; float dh = max(0., H(c + ivec2(x, y)) - h), r = max(.5, length(vec2(c + ivec2(x, y)) + .5 - q)); a += atan(dh, r) / r; }
  o = vec4(l / 9., 1. / (1. + a * .22), 0, 1); }`;
const FULL = `#version 300 es
out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 0, 1); }`;
const PROJ = `uniform vec3 eye, rt, up, fw; uniform vec4 lensv; vec4 proj(vec3 p) { vec3 d = p - eye; float q = dot(d, fw); return vec4(dot(d, rt) * lensv.x, dot(d, up) * lensv.y, q * lensv.z + lensv.w, q); }`;
const BOXV = `#version 300 es
precision highp float; ${PROJ} layout(location = 0) in vec3 at; layout(location = 1) in vec3 col; uniform float cut, grow; out vec3 pos; flat out vec3 nor, tint; flat out float high;
void main() { int f = gl_VertexID / 6, v = gl_VertexID % 6; vec2 c = vec2(v == 1 || v == 2 || v == 4 ? 1. : 0., v == 2 || v == 4 || v == 5 ? 1. : 0.);
  vec3 p = f == 0 ? vec3(c, 1.) : f == 1 ? vec3(0., c) : f == 2 ? vec3(1., c) : f == 3 ? vec3(c.x, 0., c.y) : vec3(c.x, 1., c.y);
  nor = f == 0 ? vec3(0, 0, 1) : f == 1 ? vec3(-1, 0, 0) : f == 2 ? vec3(1, 0, 0) : f == 3 ? vec3(0, -1, 0) : vec3(0, 1, 0);
  float on = at.x + at.y < cut ? 0. : 1.; pos = vec3(at.xy + p.xy * on, p.z * at.z * grow * on); tint = col; high = at.z * grow; gl_Position = proj(pos); }`;
const SHADE = `vec3 lit(vec3 b, vec3 n, float l, float a) { return b * (vec3(1., .95, .84) * 1.16 * max(0., dot(n, SUN)) * l + vec3(.62, .8, .95) * (.72 + .08 * n.z) * a); }
vec3 side(vec3 b, float z, float h) { b = mix(b, vec3(.24, .13, .07), .42); return b * mix(.62, 1., smoothstep(0., 2.2, z)) * mix(1.25, 1., smoothstep(.0, .16, h - z)); }`;
const BOXF = `#version 300 es
precision highp float; ${MARCH} ${SHADE} uniform sampler2D light; in vec3 pos; flat in vec3 nor, tint; flat in float high; out vec4 o;
void main() { vec2 f = fract(pos.xy), w = fwidth(pos.xy); vec3 b = tint; float l, a; ivec2 k; float t; int g;
  if (nor.z > .5) { b = mix(mix(b, vec3(.40, .26, .16), .6 * smoothstep(1.6, 5., high / grow)), b, grow);        // flat, the heights are brown as on the home page's map; the snow comes as they rise
    vec2 e = min(f, 1. - f) / max(w, 1e-4); float edge = clamp(min(e.x, e.y) / 1.4, 0., 1.), far = clamp(.16 / max(w.x, w.y) / 1.6, 0., 1.); b *= mix(1., mix(.7, 1., edge), far); vec2 s = mix(vec2(1), texture(light, pos.xy / G).rg, grow); l = s.r; a = s.g; }
  else { b = side(b, pos.z, high); vec3 q = pos + nor * .02; a = mix(texture(light, q.xy / G).g, 1., clamp(pos.z / max(high, .1), 0., 1.) * .6); l = dot(nor, SUN) > 0. && !march(q, SUN, 40, k, t, g) ? 1. : 0.; }
  o = vec4(pow(min(lit(b, nor, l, a), 1.), vec3(1. / 2.2)), 1); }`;
const SEAV = `#version 300 es
precision highp float; ${PROJ} out vec2 w; void main() { w = (vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) - .5) * 5000.; gl_Position = proj(vec3(w, 0.)); }`;
const SEAF = `#version 300 es
precision highp float; ${MARCH} ${SHADE} uniform sampler2D light, dist, cols; uniform vec3 eye; in vec2 w; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() { vec2 g = w / G; bool in_ = all(greaterThan(g, vec2(0))) && all(lessThan(g, vec2(1))); float D = in_ ? texture(dist, g).r * 9. : 9., px = max(fwidth(w.x), fwidth(w.y));
  D += (noise(w * .55) - .5) * .5; vec3 sea = pow(vec3(.640, .847, .918), vec3(2.2)), C = mix(sea, pow(vec3(.56, .80, .885), vec3(2.2)), smoothstep(70., 420., length(w - vec2(100, 70))));
  C = mix(C, pow(vec3(.788, .918, .949), vec3(2.2)), 1. - smoothstep(3.1, 3.4 + px, D)); C = mix(C, pow(vec3(.92, .975, .975), vec3(2.2)), 1. - smoothstep(1.5, 1.7 + px, D));
  C *= 1. + .10 * smoothstep(.38, .62, noise(vec2(w.x * .9, w.y * 2.6)) * noise(vec2(w.x * .33, w.y * .8)) * 1.6) * clamp(1.5 - px, 0., 1.);
  if (in_) { C *= mix(vec3(.60, .72, .80), vec3(1), mix(1., texture(light, g).r, grow)); vec3 d = normalize(vec3(w, 0.) - eye); d.z = -d.z; d.xy += (noise(w * 1.7) - .5) * .05; ivec2 c; float t; int f;
    if (march(vec3(w, .004), normalize(d), 26, c, t, f)) { vec3 n = f == 1 ? vec3(-sign(d.x), 0, 0) : vec3(0, -sign(d.y), 0), b = side(texelFetch(cols, c, 0).rgb, .004 + d.z * t, H(c)); C = mix(C, lit(pow(b, vec3(1.)), n, max(0., sign(dot(n, SUN))), .8), .26); } }
  o = vec4(pow(min(C, 1.), vec3(1. / 2.2)), 1); }`;

const gl = view.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) return null;
let box, sea, U, light;
function start() {
  const make = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p) || 'shader');
    return p;
  };
  const tex = (unit, w, h, kind, form, type, data, soft) => {
    const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, kind, w, h, 0, form, type, data);
    for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, s, gl.CLAMP_TO_EDGE);
    for (const s of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, s, soft ? gl.LINEAR : gl.NEAREST);
    return x;
  };
  tex(0, GW, GH, gl.R32F, gl.RED, gl.FLOAT, HT);
  // how far the water is from the land, a quarter of a cell apart, up to nine cells: the shallows
  const K = 4, away = new Uint8Array(GW * K * GH * K).fill(255);
  for (const i of cells) {
    const x = i % GW, y = Math.floor(i / GW);
    if ([1, -1, GW, -GW].every((s) => HT[i + s] > 0)) { for (let b = 0; b < K; b++) away.fill(0, (y * K + b) * GW * K + x * K, (y * K + b) * GW * K + x * K + K); continue; }
    for (let b = -4 * K; b < 5 * K; b++) for (let a = -4 * K; a < 5 * K; a++) { const u = (a + 0.5) / K, v = (b + 0.5) / K, d = Math.hypot(Math.max(0, -u, u - 1), Math.max(0, -v, v - 1)), j = (y * K + b) * GW * K + x * K + a; away[j] = Math.min(away[j], d / 9 * 255); }
  }
  tex(2, GW * K, GH * K, gl.R8, gl.RED, gl.UNSIGNED_BYTE, away, true);
  const paints = new Uint8Array(GW * GH * 4); for (const i of cells) paints.set([cols[i * 3] * 255, cols[i * 3 + 1] * 255, cols[i * 3 + 2] * 255, 255], i * 4);
  tex(3, GW, GH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, paints);
  const LW = GW * 8, LH = GH * 8, lm = tex(1, LW, LH, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, null, true), fb = gl.createFramebuffer(), lp = make(FULL, LIGHT), bare = gl.createVertexArray();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lm, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(lp); gl.uniform1i(gl.getUniformLocation(lp, 'ht'), 0); gl.uniform1f(gl.getUniformLocation(lp, 'grow'), 1);
  light = () => {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.disable(gl.DEPTH_TEST);
    gl.viewport(0, 0, LW, LH); gl.useProgram(lp); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, lm); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(boxes);
  };
  box = make(BOXV, BOXF); sea = make(SEAV, SEAF);
  U = [box, sea].map((p) => { gl.useProgram(p); for (const [n, u] of [['ht', 0], ['light', 1], ['dist', 2], ['cols', 3]]) gl.uniform1i(gl.getUniformLocation(p, n), u); return Object.fromEntries(['eye', 'rt', 'up', 'fw', 'lensv', 'cut', 'grow'].map((n) => [n, gl.getUniformLocation(p, n)])); });
  const boxes = gl.createVertexArray(); gl.bindVertexArray(boxes); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
  for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); gl.vertexAttribDivisor(i, 1); }
  light();
}
let least = 0, heights = HT;
const cut = (a, high) => {
  least = a; heights = high;
  gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RED, gl.FLOAT, heights); light();
};
function paint(L, w, h, away) {
  const near = Math.max(0.5, away * 0.1), far = 6000;
  const one = (u) => { gl.uniform3f(u.eye, ...L.eye); gl.uniform3f(u.rt, ...L.r); gl.uniform3f(u.up, ...L.u); gl.uniform3f(u.fw, ...L.f); gl.uniform1f(u.grow, L.g); gl.uniform4f(u.lensv, 2 * L.k / w, 2 * L.k * L.s / h, (far + near) / (far - near), -2 * far * near / (far - near)); };
  gl.viewport(0, 0, view.width, view.height); gl.clearColor(0.56, 0.80, 0.885, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(box); one(U[0]); gl.uniform1f(U[0].cut, least); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, cells.length);
  gl.useProgram(sea); one(U[1]); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
start();
// A graphics chip may drop a page's pictures (sleep, a driver): everything is made again when it is back.
view.addEventListener('webglcontextlost', (e) => e.preventDefault());
view.addEventListener('webglcontextrestored', () => { start(); cut(least, heights); view.dispatchEvent(new Event('again')); });
return { paint, cut, top: TOP, gl };
};
