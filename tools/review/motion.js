// In the page: one record through a whole play, looking at every frame.
// hits: a lid pane, the disc or the other face-out record inside the sleeve in hand, or the disc inside a lid pane.
// jumps: how far the camera, sleeve, disc, arm or lid moves from frame to frame changes by more than LIMIT at once.
window.__motion = async id => {
  const T = window.__T, V = window.__V, THREE = T.THREE, v = new THREE.Vector3(), r = T.R.find(x => x.id === id), hits = {}, jumps = [], LIMIT = 2.5;
  const samples = m => {                                // points about every unit over a mesh
    if (m.userData.pts) return m.userData.pts;
    const P = m.geometry.attributes.position, I = m.geometry.index, a = [], n = I ? I.count : P.count, g = i => new THREE.Vector3().fromBufferAttribute(P, I ? I.getX(i) : i);
    for (let i = 0; i < n; i += 3) { const A = g(i), B = g(i + 1), C = g(i + 2), k = Math.min(60, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), A.distanceTo(C)))); for (let x = 0; x <= k; x++) for (let y = 0; y <= k - x; y++) a.push(new THREE.Vector3().addScaledVector(A, x / k).addScaledVector(B, y / k).addScaledVector(C, (k - x - y) / k)); }
    return m.userData.pts = a;
  };
  const near = (m, o) => {                              // the balls around two meshes touch; most pairs stop here
    const c = [m, o].map(x => { if (!x.geometry.boundingSphere) x.geometry.computeBoundingSphere(); return x.geometry.boundingSphere.clone().applyMatrix4(x.matrixWorld); });
    return c[0].intersectsSphere(c[1]);
  };
  const boxOf = o => { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); return new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); };
  const apart = (m, o) => !near(m, o) || !boxOf(m).intersectsBox(boxOf(o));
  const inSleeve = (s, m) => { let d = 0; if (apart(m, s.mesh)) return 0; const M = s.mesh.matrixWorld.clone().invert().multiply(m.matrixWorld); for (const q of samples(m)) { v.copy(q).applyMatrix4(M); d = Math.max(d, Math.min(s.th / 2 - Math.abs(v.x), s.size / 2 - Math.abs(v.y), s.size / 2 - Math.abs(v.z))); } return d; };
  const panes = []; T.lid.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); panes.push(o); } });
  const inPane = (m, o) => { let d = 0; if (apart(m, o)) return 0; const b = o.geometry.boundingBox, M = o.matrixWorld.clone().invert().multiply(m.matrixWorld); for (const q of samples(m)) { v.copy(q).applyMatrix4(M); d = Math.max(d, Math.min(v.x - b.min.x, b.max.x - v.x, v.y - b.min.y, b.max.y - v.y, v.z - b.min.z, b.max.z - v.z)); } return d; };
  const hit = (what, d) => { if (d > .03) hits[what] = Math.max(hits[what] || 0, +d.toFixed(2)); };
  const track = {
    camera: () => [T.camera.position.clone(), new THREE.Vector3(0, 0, -60).applyQuaternion(T.camera.quaternion)],
    sleeve: () => [new THREE.Vector3(0, r.size / 2, r.size / 2).applyMatrix4(r.mesh.matrixWorld)],
    disc: () => T.discG.visible ? [new THREE.Vector3(15, 0, 0).applyMatrix4(T.discM.matrixWorld)] : null,
    arm: () => [new THREE.Vector3(-24, 3, 0).applyMatrix4(T.armLift.matrixWorld)],
    lid: () => [new THREE.Vector3(0, 9, 35).applyMatrix4(T.lid.matrixWorld)],
  };
  const last = {}; let step = '', n = 0;
  const look = () => {
    T.scene.updateMatrixWorld(true);
    for (const k in track) {
      const a = track[k](), o = last[k]; if (!a) { last[k] = null; continue; }
      const d = o && a.map((x, i) => x.distanceTo(o.p[i]));
      if (o && o.d) d.forEach((x, i) => { if (Math.abs(x - o.d[i]) > LIMIT) jumps.push(`${step}: ${k} ${o.d[i].toFixed(1)} to ${x.toFixed(1)}`); });
      last[k] = {p: a, d};
    }
    if (n++ % 2 || !T.cur) return;                      // every other frame is enough for things passing through
    for (const o of panes) { hit(step + ': lid in sleeve', inSleeve(r, o)); if (T.discG.visible) hit(step + ': disc in lid', inPane(T.discM, o)); }
    hit(step + ': sleeve in the wall', -24 - new THREE.Box3().setFromObject(r.mesh, true).min.z);
    if (r.face) for (const o of T.R) if (o.face && o !== r) hit(step + ': through the other face-out record', inSleeve(r, o.mesh));
  };
  const go = async (name, f, extra) => { step = name; f(); await V.idle(look); if (extra) await V.run(extra, look); };
  await go('pull', () => T.pull(r)); await go('take', () => T.takeOut()); await go('needle', () => T.armTap(), 1000);
  r.ms = T.sideEnd(r) - 10; await go('flip', () => {}, 9000); while (T.busy) await V.step();
  const flipped = r.side === 1;
  await go('easel', () => { T.setView('easel', 1300); T.turnSleeve(r, true); }); const sharp = !!r.backLo; await go('close', () => { T.turnSleeve(r, false); T.setView('close', 1500); });
  await go('put back', () => T.putBack(), 500);
  // once more, put away with the back of the sleeve still showing
  await go('pull again', () => T.pull(r)); await go('take again', () => T.takeOut()); await go('back out', () => { T.setView('easel', 1300); T.turnSleeve(r, true); });
  await go('put back from its back', () => T.putBack(), 500);
  // and while it is halfway round
  await go('pull third', () => T.pull(r)); await go('take third', () => T.takeOut()); await go('back out third', () => { T.setView('easel', 1300); T.turnSleeve(r, true); });
  T.turnSleeve(r, false); step = 'halfway'; await V.run(600, look); await go('put back halfway round', () => T.putBack(), 500);
  if (T.zoomHalf !== null) { T.zoomOut(); await V.idle(); }
  return {done: flipped && T.phase === 'shelf', phase: T.phase + ' side ' + r.side, sharp, kept: !!r.backLo, hits: Object.entries(hits).map(e => e.join(' ')), jumps};
};
