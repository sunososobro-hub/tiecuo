// The worker that grows the world (#1118): math.js and world.js of the author stand before this, and the
// places in capitals are filled with what main.js.patch.js takes out of his main.js, in the order it has there
onmessage = ({ data: { D, flyPts, POSES } }) => {
  {
/*ROCK*/
  }
/*NEAR*/
  const T = buildTerrain(D);
  const Wd = makeWorld(D, T, flyPts, POSES);
  const floors = POSES.map((p) => p[1] + Wd.gy(p[0], p[2]));
/*MESHES*/
  // functions cannot be sent, and what only the generator needs is not
  Wd.gy = T.smp = T.wp = T.wn = 0;
  const all = { CI, CG, T, Wd, floors, allV, allI, meshes: meshes.map((m) => ({ ib: { length: m.ib.length }, i0: m.i0, v0: m.v0 })) };
  const buffers = new Set(), look = (o) => {
    if (ArrayBuffer.isView(o)) buffers.add(o.buffer);
    else if (o instanceof ArrayBuffer) buffers.add(o);
    else if (o && typeof o === 'object') Object.values(o).forEach(look);
  };
  look(all);
  postMessage(all, [...buffers]);
};
