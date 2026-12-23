window.__T = {THREE, scene, camera, renderer, composer, R, armLift, lid, discG, discM, tweens, sp,
  get cur() { return cur; }, get phase() { return phase; }, get busy() { return busy; }, get view() { return viewName; }, get playing() { return playing; },
  get cueUp() { return cueUp; }, get lifted() { return lifted; }, get zoomHalf() { return zoomHalf; },
  pull, takeOut, armTap, putBack, cueTap, setView, turnSleeve, zoomTo, zoomOut, liftRec, lower, playTrack, sideStart, sideEnd};
Object.assign(window.__T, {TT, PC, platterW, DISC_REST_Y, armPlay, ARM_DOWN, ARM_REST, UP_REST, setArm: (t, u) => { armTheta = t; armUp = u; applyArm(); }, setDisc, refreshCover, lightPreset, film, bokeh, gtao, applyCam, setCs: c => { cs = c; }, VIEWS, armPivot, platter, mat, sheen, KEYS, SHELF, restack, snugEnd, sheenMat, discCanvas, FACE_SLOTS, facePose, faceShade: () => faceShade && faceShade(), DECOR, renderer, scene, L, PIV, SHX, W_IN, ROWB, LEDGE_FRONT, armLift, armGet: () => armTheta});
