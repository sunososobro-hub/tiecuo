// ============================================================================
// ours, not the author's: the fish and turtles of the game's library in his water (#1314)
// ============================================================================
// Stands before main.js, which calls it in three places (main.js.patch.js): what needs the graphics card is made ready beside the
// rest (readyLife), put in before the first picture (startLife), and drawn in place of his fish (drawLife). Each of his schools
// gets one kind of fish and swims as it did, to the same numbers. They are lit by his own functions: sun, shadow, sky and haze.
// Without models, or for a school whose model did not come, his own fish are drawn: nothing here holds up the way in
//   giveLife(life)         from the game, once: src/app/three/gardenLife.ts says what is in it
const W_LIFE = S_B + /*wgsl*/`
@group(1) @binding(0) var tL: texture_2d<f32>;
@group(1) @binding(1) var<uniform> poses: array<vec4f, 1536>; // 32 moments of 16 bones, three rows each
struct FI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) uv: vec2f,
  @location(6) a: vec4f, @location(7) b: vec4f, @location(8) h: vec4f };
struct TI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) uv: vec2f, @location(4) j: vec4u, @location(5) w: vec4f,
  @location(6) a: vec4f, @location(7) b: vec4f, @location(8) h: vec4f };
struct LO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec3f, @location(4) lt: f32 };
// vsFish of W_ANIM with the nose to +z and the back to +y. h.xyz are its hs() of the seed, worked out beforehand.
// |h.w|: meters within which a fish has its finer shape; that one is drawn with h.w > 0, the simpler one with h.w < 0
@vertex fn vsFish(i: FI) -> LO {
  var o: LO;
  let s = i.b.x; let R = i.a.w; let t = g.cam.w;
  let ta = t * i.b.y + i.b.w * 6.3 + (i.h.x - .5) * (26. / R);
  let ph = i.b.w * 17.;
  let P = i.a.xyz + vec3f(R * cos(ta), 2.2 * sin(3. * ta + ph), R * .6 * sin(ta));
  let T = normalize(vec3f(-R * sin(ta), 6.6 * cos(3. * ta + ph), R * .6 * cos(ta))) * sign(i.b.y);
  let S = normalize(cross(vec3f(0., 1., 0.), T)); let Up = cross(T, S);
  let C = P + S * ((i.h.y - .5) * 5. + sin(t * .6 + s * 40.) * .5) + Up * ((i.h.z - .5) * 3.2 + cos(t * .5 + s * 31.) * .4);
  if ((distance(C, g.cam.xyz) < abs(i.h.w)) != (i.h.w > 0.)) { o.cp = vec4f(2., 2., 2., 1.); return o; }
  let len = i.b.z * (.75 + .5 * i.h.z);
  var l = i.p * len;
  let bend = t * 9. + s * 50. + l.z * 5.;
  l.x += sin(bend) * .22 * (.25 * len - l.z);
  // the skin turns with the bend
  let sl = .22 * (5. * cos(bend) * (.25 * len - l.z) - sin(bend));
  let n = normalize(vec3f(i.n.x, i.n.y, i.n.z - sl * i.n.x));
  let w = C + S * l.x + Up * l.y + T * l.z;
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = S * n.x + Up * n.y + T * n.z; o.uv = i.uv; o.c = i.c.rgb;
  o.lt = shadow1(w);
  return o;
}
// fsFish of W_ANIM with the picture for its colours. The water has taken the red and yellow out of the light down there, and one sees
// mostly the side away from the sun: a fish near the eye was a dark blue shape. Within CLEAR meters it gets light with its
// colours in it again, as much as falls on it there and no less than a diver's lamp gives; beyond, it is lit as his are
const CLEAR = vec2f(2.5, 10.);
fn nearLight(light: vec3f, d: f32) -> vec3f {
  let k = 1. - ss(CLEAR.x, CLEAR.y, d);
  return mix(light, vec3f(.8, 1., .9) * max(dot(light, vec3f(.3, .5, .2)) * 1.5, .45), k * .75);
}
@fragment fn fsFish(i: LO, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let n = normalize(i.n) * select(-1., 1., front); let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let z = zone(i.wp); let vv = vol(i.wp);
  let alb = textureSample(tL, sR, i.uv).rgb * i.c;
  let E = sunE(i.wp.y, z) * i.lt;
  var c = alb * nearLight(E * (.25 + .75 * sat(dot(n, L))) + amb(i.wp, n, vv.g, z) * 1.3, distance(i.wp, g.cam.xyz));
  c += E * pow(sat(dot(n, normalize(V + L))), 24.) * 1.6 + vec3f(.3, .6, .7) * pow(1. - sat(dot(n, V)), 3.) * .25 * vv.g;
  return fin(fog(c, i.wp, z));
}
fn bone(j: u32, f: f32) -> mat3x4f {
  let a = (u32(f) % 32u) * 48u + j * 3u; let b = ((u32(f) + 1u) % 32u) * 48u + j * 3u; let u = fract(f);
  return mat3x4f(mix(poses[a], poses[b], u), mix(poses[a + 1u], poses[b + 1u], u), mix(poses[a + 2u], poses[b + 2u], u));
}
// the way of vsManta of W_ANIM; h.x: how many seconds its strokes take, h.y: how far it goes up and down, in meters
@vertex fn vsTurtle(i: TI) -> LO {
  var o: LO;
  let t = g.cam.w; let R = i.a.w; let sz = i.b.z;
  let ta = t * i.b.y + i.b.x;
  let C = i.a.xyz + vec3f(R * cos(ta), i.h.y * sin(2. * ta + i.b.w), R * .75 * sin(ta));
  let T = normalize(vec3f(-R * sin(ta), 2. * i.h.y * cos(2. * ta + i.b.w), R * .75 * cos(ta)) * sign(i.b.y));
  var S = normalize(cross(vec3f(0., 1., 0.), T)); var Up = cross(T, S);
  let bank = -.16 * sign(i.b.y);
  let S2 = S * cos(bank) + Up * sin(bank); Up = Up * cos(bank) - S * sin(bank); S = S2;
  let f = fract(t / i.h.x + i.b.w) * 32.;
  let m = bone(i.j.x, f) * i.w.x + bone(i.j.y, f) * i.w.y + bone(i.j.z, f) * i.w.z + bone(i.j.w, f) * i.w.w;
  let l = vec4f(i.p, 1.) * m * sz; let n = normalize(vec4f(i.n.xyz, 0.) * m);
  let w = C + S * l.x + Up * l.y + T * l.z;
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = S * n.x + Up * n.y + T * n.z; o.uv = i.uv; o.c = i.c.rgb;
  o.lt = 1.;
  return o;
}
// the light of fsManta of W_ANIM: the ripples of the surface play over it
@fragment fn fsTurtle(i: LO) -> @location(0) vec4f {
  let ca = caus(i.wp, length(i.wp - g.cam.xyz));
  let n = normalize(i.n); let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let z = zone(i.wp); let vv = vol(i.wp);
  let alb = textureSample(tL, sR, i.uv).rgb * i.c;
  let E = sunE(i.wp.y, z) * shadow4(i.wp + n * .1);
  let fillN = vec3f(n.x, abs(n.y) * .55 + .25, n.z);
  var c = alb * (E * sat(dot(n, L)) * (.3 + ca) + amb(i.wp, fillN, vv.g, z) * 1.1 + side(i.wp, n, 1., z) * .8);
  c += E * pow(sat(dot(n, normalize(V + L))), 30.) * .25 * (.3 + ca) + amb(i.wp, vec3f(0., 1., 0.), vv.g, z) * pow(1. - sat(dot(n, V)), 3.) * .2;
  return fin(fog(c, i.wp, z));
}
`;
const lifeGiven = new Promise((r) => { window.giveLife = r; });
/** What is on the graphics card, and once it is put in his world, what is drawn */
let lifeMade = null, lifeDrawn = null;
/** His hs(): the chances of a fish, out of its seed */
const lifeChance = (x) => { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); };
const LIFE_STEP = 12; // numbers of one fish or turtle

/** Beside the rest: the shaders need nothing of the game, the models come when they come */
const readyLife = async () => {
  const at = [[0, 0, 'float32x3'], [1, 12, 'snorm8x4'], [2, 16, 'unorm8x4'], [3, 20, 'float32x2']], bones = [[4, 28, 'uint8x4'], [5, 32, 'unorm8x4']];
  const points = (list, arrayStride) => ({ arrayStride, attributes: list.map((a) => A(...a)) });
  const each = { arrayStride: LIFE_STEP * 4, stepMode: 'instance', attributes: [A(6, 0, 'float32x4'), A(7, 16, 'float32x4'), A(8, 32, 'float32x4')] };
  const picture = { binding: 0, visibility: SS.FRAGMENT, texture: {} }, module = mod(W_LIFE);
  const groups = [[picture], [picture, { binding: 1, visibility: SS.VERTEX, buffer: {} }]].map((entries) => device.createBindGroupLayout({ entries }));
  const pipe = (name, group, buffers) => device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, group] }),
    vertex: { module, entryPoint: 'vs' + name, buffers }, fragment: { module, entryPoint: 'fs' + name, targets: [{ format: HDR }] },
    primitive: { topology: 'triangle-list' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' }, multisample: { count: AA } });
  const pipes = Promise.all([pipe('Fish', groups[0], [points(at, 28), each]), pipe('Turtle', groups[1], [points([...at, ...bones], 36), each])]);
  pipes.catch(() => 0);
  const given = await lifeGiven;
  const put = async ({ vertices, indices, picture }, group, more = []) => {
    const image = await createImageBitmap(picture, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), { width, height } = image;
    const mips = Math.floor(Math.log2(Math.max(width, height))) + 1;
    const t = device.createTexture({ size: [width, height], format: 'rgba8unorm', mipLevelCount: mips, viewFormats: ['rgba8unorm-srgb'], usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });
    const level = (baseMipLevel) => t.createView({ baseMipLevel, mipLevelCount: 1 });
    Q.copyExternalImageToTexture({ source: image }, { texture: t }, [width, height]);
    image.close();
    const shrink = await pMip8, e = device.createCommandEncoder();
    for (let i = 1; i < mips; i++) { const r = e.beginRenderPass({ colorAttachments: [colorAtt(level(i), true)] }); r.setPipeline(shrink); r.setBindGroup(0, blitBG(level(i - 1))); r.draw(3); r.end(); }
    Q.submit([e.finish()]);
    return { vb: buf(vertices, BU.VERTEX), ib: buf(indices, BU.INDEX), n: indices.length,
      group: device.createBindGroup({ layout: group, entries: [{ binding: 0, resource: t.createView({ format: 'rgba8unorm-srgb' }) }, ...more] }) };
  };
  const fish = await Promise.all(given.fish.map(async (kind) => kind && { length: kind.length, near: await put(kind.near, groups[0]), far: await put(kind.far, groups[0]) }));
  let turtle = null;
  if (given.turtle) {
    const poses = [{ binding: 1, resource: { buffer: buf(given.turtle.poses, BU.UNIFORM) } }];
    turtle = { near: await put(given.turtle.near, groups[1], poses), far: await put(given.turtle.far, groups[1], poses) };
  }
  const [pFishes, pTurtle] = await pipes;
  lifeMade = { given, fish, turtle, pFishes, pTurtle };
};

/** Shares the models out to his schools. Not while somebody is looking: then the next time one comes in */
const startLife = () => {
  if (!lifeMade || lifeDrawn) return;
  const { given, fish, turtle } = lifeMade, own = Wd.fish, near = given.reach * (isPhone ? given.phone : 1), schools = [];
  const all = new Float32Array(own.length / 8 * LIFE_STEP);
  for (let i = 0; i < own.length / 8; i++) {
    const [x, y, z, R, seed, speed, , phase] = own.subarray(i * 8, i * 8 + 8);
    let school = schools[schools.length - 1];
    if (!school || school.x !== x || school.y !== y || school.z !== z || school.R !== R) schools.push(school = { x, y, z, R, first: i, n: 0, kind: fish[schools.length % fish.length] });
    school.n++;
    all.set([x, y, z, R, seed, speed, school.kind ? school.kind.length : 0, phase, lifeChance(seed), lifeChance(seed + 0.37), lifeChance(seed + 0.71), -near], i * LIFE_STEP);
  }
  const turtles = turtle ? given.turtles.map(([x, y, z, R, start, speed, size, phase, rise], i) => ({ x, y, z, R, start, speed, size, phase, rise, i })) : [];
  lifeDrawn = { ...lifeMade, near, schools, turtles, all, some: new Float32Array(MOST_NEAR * LIFE_STEP),
    ibAll: buf(all, BU.VERTEX), ibSome: device.createBuffer({ size: MOST_NEAR * LIFE_STEP * 4, usage: BU.VERTEX | BU.COPY_DST }),
    ibTurtles: buf(new Float32Array(turtles.length ? turtles.flatMap((t) => [t.x, t.y, t.z, t.R, t.start, t.speed, t.size, t.phase, given.turtle.seconds, t.rise, 0, 0]) : LIFE_STEP), BU.VERTEX) };
};
/** Fish with their finer shape at once: what does not fit is not there for a moment, so more than ever come that near */
const MOST_NEAR = 512;

/** Whether a ball is in the picture */
const lifeSeen = (x, y, z, r) => {
  x -= F[CX]; y -= F[CY]; z -= F[CZ];
  const ahead = x * F[FX] + y * F[FY] + z * F[FZ], tx = TANH * W / H;
  return ahead > -r && Math.abs(x * F[RX] + z * F[RZ]) < ahead * tx + r * Math.sqrt(1 + tx * tx) && Math.abs(x * F[UX] + y * F[UY] + z * F[UZ]) < ahead * TANH + r * Math.sqrt(1 + TANH * TANH);
};
/** In place of his fish, in the middle of his picture. False: nothing was drawn, and his own are wanted */
const drawLife = (r) => {
  if (!lifeDrawn) return false;
  const { near, schools, turtles, all, some, ibAll, ibSome, ibTurtles, pFishes, pTurtle, turtle } = lifeDrawn, t = F[TIME], near2 = (near + 0.1) ** 2;
  const draw = (part, first, n) => { r.setBindGroup(1, part.group); r.setVertexBuffer(0, part.vb); r.setIndexBuffer(part.ib, 'uint32'); r.drawIndexed(part.n, n, 0, 0, first); };
  let used = 0;
  r.setPipeline(pFishes);
  for (const s of schools) {
    // how far its fish are from its middle: the way round, and how far they stray from it
    const far = s.R + 5;
    s.isSeen = lifeSeen(s.x, s.y, s.z, far); s.at = used; s.close = 0;
    if (!s.isSeen || !s.kind) continue;
    r.setVertexBuffer(1, ibAll); draw(s.kind.far, s.first, s.n);
    if (Math.hypot(s.x - F[CX], s.y - F[CY], s.z - F[CZ]) > far + near) continue;
    for (let i = s.first; i < s.first + s.n && used < MOST_NEAR; i++) {
      // the sums of vsFish, as far as needed
      const o = i * LIFE_STEP, seed = all[o + 4], ta = t * all[o + 5] + all[o + 7] * 6.3 + (all[o + 8] - 0.5) * (26 / s.R), c = Math.cos(ta), q = Math.sin(ta);
      const x = s.x + s.R * c - F[CX], z = s.z + s.R * 0.6 * q - F[CZ];
      if (x * x + z * z > (near + 4) ** 2) continue;
      const a = 3 * ta + all[o + 7] * 17, y = s.y + 2.2 * Math.sin(a) - F[CY], way = Math.sign(all[o + 5]);
      let Tx = -s.R * q * way, Ty = 6.6 * Math.cos(a) * way, Tz = s.R * 0.6 * c * way; const l = Math.hypot(Tx, Ty, Tz); Tx /= l; Ty /= l; Tz /= l;
      const m = Math.hypot(Tx, Tz), Sx = Tz / m, Sz = -Tx / m, aside = (all[o + 9] - 0.5) * 5 + Math.sin(t * 0.6 + seed * 40) * 0.5, over = (all[o + 10] - 0.5) * 3.2 + Math.cos(t * 0.5 + seed * 31) * 0.4;
      const dx = x + Sx * aside + Ty * Sz * over, dy = y + (Tz * Sx - Tx * Sz) * over, dz = z + Sz * aside - Ty * Sx * over;
      if (dx * dx + dy * dy + dz * dz > near2) continue;
      for (let k = 0; k < LIFE_STEP; k++) some[used * LIFE_STEP + k] = all[o + k];
      some[used++ * LIFE_STEP + 11] = near; s.close++;
    }
  }
  if (used) {
    Q.writeBuffer(ibSome, 0, some, 0, used * LIFE_STEP);
    r.setVertexBuffer(1, ibSome);
    for (const s of schools) if (s.close) draw(s.kind.near, s.at, s.close);
  }
  r.setPipeline(pTurtle); r.setVertexBuffer(1, ibTurtles);
  for (const s of turtles) {
    const ta = t * s.speed + s.start, x = s.x + s.R * Math.cos(ta), y = s.y + s.rise * Math.sin(2 * ta + s.phase), z = s.z + s.R * 0.75 * Math.sin(ta);
    if (lifeSeen(x, y, z, s.size)) draw(Math.hypot(x - F[CX], y - F[CY], z - F[CZ]) < near * 1.5 ? turtle.near : turtle.far, s.i, 1);
  }
  // a school whose model did not come
  r.setPipeline(pFish); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32'); r.setVertexBuffer(1, ibFish);
  for (const s of schools) if (s.isSeen && !s.kind) r.drawIndexed(FISH.ib.length, s.n, FISH.i0, FISH.v0, s.first);
  return true;
};
