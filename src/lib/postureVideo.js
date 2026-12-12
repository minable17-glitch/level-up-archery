// 자세평가 영상의 프레임별 관절(MediaPipe Pose 33점) → 채점 3항목(스탠스·드로우·앵커) "추천".
// 순수 함수(브라우저 없이 테스트 가능). 좌표는 화면 기준 0~1(y는 아래로 증가).
// 사람마다·촬영 거리마다 크기가 다르므로 모든 거리는 "상체 길이(어깨 가운데~엉덩이 가운데)"로 나눠 비교한다.
//
// 모델이 주는 3D 좌표(worldLandmarks, 엉덩이 가운데 기준 미터)가 있으면 손~얼굴 거리·팔꿈치 높이·상체 기울기는 3D로 잰다.
// (뒤에서 비스듬히 찍으면 화면 좌표로는 손이 얼굴에서 떨어져 보이는 착시가 큼 → 3D가 훨씬 안정적)
// 몸 흔들림·발 움직임은 화면 좌표로(3D 좌표는 엉덩이가 늘 원점이라 흔들림이 안 보임).
//
// 참고용이다 — 최종 판단은 선생님. 확신이 없으면 'unsure'(?)로 돌려준다.
// 뒤에서 비스듬히 찍은 영상은 활 든 팔이 잘 안 잡혀서, 당기는 손·팔꿈치·얼굴·발·몸통 위주로 본다.

const VIS = 0.5;
const P = {
  NOSE: 0, L_EAR: 7, R_EAR: 8, MOUTH_L: 9, MOUTH_R: 10,
  L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16,
  L_HIP: 23, R_HIP: 24, L_ANK: 27, R_ANK: 28,
};

const vis = (p) => (p ? (p.visibility ?? 1) : 0);
const ok = (p) => vis(p) >= VIS;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const std = (xs) => { if (xs.length < 2) return 0; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const mid3 = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });

// 얼굴 기준점: 입(양 끝)·코 → 안 보이면 귀. 보이는지는 화면 좌표(lm)로, 위치는 g(3D 또는 화면)로.
function faceOf(lm, g) {
  let idx = [P.MOUTH_L, P.MOUTH_R, P.NOSE].filter((i) => ok(lm[i]));
  if (!idx.length) idx = [P.L_EAR, P.R_EAR].filter((i) => ok(lm[i]));
  if (!idx.length) return null;
  const n = idx.length;
  return { x: idx.reduce((a, i) => a + g[i].x, 0) / n, y: idx.reduce((a, i) => a + g[i].y, 0) / n, z: idx.reduce((a, i) => a + (g[i].z || 0), 0) / n };
}

// 프레임 하나에서 쓸 값들(몸통이 안 보이면 null). wl: 3D 좌표(있으면)
export function frameFeatures(lm, wl = null) {
  if (!lm || lm.length < 29) return null;
  if (![P.L_SH, P.R_SH, P.L_HIP, P.R_HIP].every((i) => ok(lm[i]))) return null;
  const imgSh = mid(lm[P.L_SH], lm[P.R_SH]), imgHip = mid(lm[P.L_HIP], lm[P.R_HIP]);
  const imgS = dist(imgSh, imgHip);
  if (imgS < 0.02) return null;
  const world = !!(wl && wl.length >= 29);
  const g = world ? wl : lm;
  const d = world ? dist3 : dist;
  const sh = mid3(g[P.L_SH], g[P.R_SH]), hip = mid3(g[P.L_HIP], g[P.R_HIP]);
  const S = d(sh, hip);
  if (!(S > 0)) return null;
  const lean = (Math.acos(Math.max(-1, Math.min(1, (hip.y - sh.y) / S))) * 180) / Math.PI; // 0 = 곧게 섬
  const arm = (s, e, w) => ({ sh: g[s], el: g[e], wr: g[w], elOk: ok(lm[e]), wrOk: ok(lm[w]) });
  return {
    world, d, S, sh, hip, lean, face: faceOf(lm, g),
    arms: { left: arm(P.L_SH, P.L_EL, P.L_WR), right: arm(P.R_SH, P.R_EL, P.R_WR) },
    imgS, imgHip,
    ank: ok(lm[P.L_ANK]) && ok(lm[P.R_ANK]) ? { l: lm[P.L_ANK], r: lm[P.R_ANK] } : null,
  };
}

// 활을 든(당긴) 상태인가: 이 팔(당기는 쪽)의 손·팔꿈치가 어깨 높이 근처까지 올라와 있고,
// 반대 팔(활 든 팔)도 보이면 같이 올라와 있음. 팔을 내리고 쉬는 장면과 구분하는 용도(손이 얼굴에 왔는지는 안 봄).
function raised(f, side) {
  const a = f.arms[side], o = f.arms[side === 'left' ? 'right' : 'left'];
  if (!a.wrOk) return false;
  const handHigh = a.wr.y <= f.sh.y + 0.35 * f.S;
  const elbowUp = !a.elOk || a.el.y <= a.sh.y + 0.45 * f.S;
  const otherUp = !o.wrOk || o.wr.y <= f.sh.y + 0.45 * f.S;
  return handHigh && elbowUp && otherUp;
}
const faceDist = (f, side) => (f.face && f.arms[side].wrOk ? f.d(f.arms[side].wr, f.face) / f.S : Infinity);

// frames: [{ t: 초, lm: 33점 }] (시간 순) → { stance, draw, anchor, shots, ... }
// 각 항목: { verdict: 'good' | 'bad' | 'unsure', reason, t(근거 장면 초, 없으면 null), detail }
export function analyzePostureFrames(frames, { step = 0.25 } = {}) {
  const fs = frames.map((fr) => ({ t: fr.t, f: frameFeatures(fr.lm, fr.wl) })).filter((x) => x.f);
  const unsureAll = (reason) => ({
    framesTotal: frames.length, framesWithPerson: fs.length, shots: [], drawSide: null,
    stance: { verdict: 'unsure', reason, t: null }, draw: { verdict: 'unsure', reason, t: null }, anchor: { verdict: 'unsure', reason, t: null },
  });
  if (!frames.length || fs.length < Math.max(3, frames.length * 0.3)) return unsureAll('영상에서 사람이 잘 안 잡혀요. (몸 전체가 나오게 찍었는지 확인)');

  // 당기는 손: 팔을 든 장면에서 얼굴에 더 가까운 손(활 든 손은 과녁 쪽으로 멀리 뻗음)
  const near = { left: [], right: [] };
  for (const { f } of fs) for (const sd of ['left', 'right']) if (raised(f, sd) && f.face) near[sd].push(faceDist(f, sd));
  const ml = median(near.left), mr = median(near.right);
  const drawSide = near.right.length >= 3 && (ml == null || near.left.length < 3 || mr <= ml) ? 'right' : near.left.length >= 3 ? 'left' : 'right';
  const aim = fs.filter(({ f }) => raised(f, drawSide) && f.face);

  // 활을 당긴 구간(=한 발) 나누기: 끊긴 시간이 길면 다음 발
  const gap = Math.max(0.75, step * 2.5);
  const shots = [];
  for (const x of aim) {
    const cur = shots[shots.length - 1];
    if (cur && x.t - cur.end <= gap) { cur.end = x.t; cur.items.push(x); } else shots.push({ start: x.t, end: x.t, items: [x] });
  }
  const real = shots.filter((s) => s.items.length >= 2);

  const result = { framesTotal: frames.length, framesWithPerson: fs.length, drawSide, shots: real.map((s) => ({ start: s.start, end: s.end })) };

  // ── 스탠스: 발의 균형이 안정적인가 → 당기는 동안 몸통이 곧고 덜 흔들리며 발이 안 움직이는지
  {
    const base = real.length ? real.flatMap((s) => s.items) : fs;
    const withAnk = base.filter(({ f }) => f.ank);
    if (withAnk.length < base.length * 0.5) {
      result.stance = { verdict: 'unsure', reason: '발이 화면에 잘 안 보여요.', t: null };
    } else {
      const lean = median(base.map(({ f }) => f.lean));
      const groups = real.length ? real.map((s) => s.items) : [base];
      const sway = median(groups.map((g) => std(g.map(({ f }) => f.imgHip.x / f.imgS))));
      const feetMove = Math.max(...groups.map((g) => {
        const a = g.filter(({ f }) => f.ank);
        if (a.length < 2) return 0;
        const xs = a.map(({ f }) => ((f.ank.l.x + f.ank.r.x) / 2) / f.imgS);
        return Math.max(...xs) - Math.min(...xs);
      }));
      const worst = base.reduce((w, x) => (x.f.lean > w.f.lean ? x : w), base[0]);
      const detail = `상체 기울기 ${Math.round(lean)}°, 흔들림 ${sway.toFixed(2)}, 발 움직임 ${feetMove.toFixed(2)}`;
      if (lean > 18 || sway > 0.08 || feetMove > 0.3) {
        const why = lean > 18 ? '상체가 많이 기울어 있어요' : feetMove > 0.3 ? '당기는 중에 발이 움직여요' : '당기는 중에 몸이 많이 흔들려요';
        result.stance = { verdict: 'bad', reason: `${why}.`, t: worst.t, detail };
      } else if (lean <= 12 && sway <= 0.05 && feetMove <= 0.18) {
        result.stance = { verdict: 'good', reason: '상체가 곧고, 당기는 동안 흔들림이 적어요.', t: (real[0] || { start: base[0].t }).start, detail };
      } else {
        result.stance = { verdict: 'unsure', reason: '애매해요 — 직접 확인해 주세요.', t: worst.t, detail };
      }
    }
  }

  if (!real.length) {
    const reason = '활을 당긴 장면을 못 찾았어요. (손이 가려졌거나 당기기 전 영상일 수 있어요)';
    result.draw = { verdict: 'unsure', reason, t: null };
    result.anchor = { verdict: 'unsure', reason, t: null };
    return result;
  }

  // ── 드로우: 당길 때 팔꿈치가 떨어지지 않는가 → 팔꿈치 높이(어깨 대비)와, 버티는 동안 처지는 정도
  {
    const items = real.flatMap((s) => s.items).filter(({ f }) => f.arms[drawSide].elOk);
    if (items.length < Math.max(2, real.flatMap((s) => s.items).length * 0.5)) {
      result.draw = { verdict: 'unsure', reason: '당기는 팔 팔꿈치가 잘 안 보여요.', t: null };
    } else {
      const low = (x) => (x.f.arms[drawSide].el.y - x.f.arms[drawSide].sh.y) / x.f.S; // +면 어깨보다 낮음
      const med = median(items.map(low));
      let dropT = null, maxDrop = 0;
      for (const s of real) {
        const it = s.items.filter(({ f }) => f.arms[drawSide].elOk);
        if (it.length < 3) continue;
        const head = it.slice(0, Math.max(1, Math.ceil(it.length * 0.3)));
        const start = median(head.map(low));
        for (const x of it.slice(head.length)) { const d = low(x) - start; if (d > maxDrop) { maxDrop = d; dropT = x.t; } }
      }
      const worst = items.reduce((w, x) => (low(x) > low(w) ? x : w), items[0]);
      const detail = `팔꿈치 높이(어깨 대비) ${med >= 0 ? '+' : ''}${med.toFixed(2)}, 버티는 중 처짐 ${maxDrop.toFixed(2)}`;
      if (med > 0.22 || maxDrop > 0.2) {
        result.draw = { verdict: 'bad', reason: maxDrop > 0.2 ? `당긴 뒤 팔꿈치가 처져요 (${fmt(dropT)}).` : '당길 때 팔꿈치가 어깨보다 많이 낮아요.', t: maxDrop > 0.2 ? dropT : worst.t, detail };
      } else if (med <= 0.12 && maxDrop <= 0.12) {
        result.draw = { verdict: 'good', reason: '당길 때 팔꿈치가 어깨 높이로 유지돼요.', t: items[Math.floor(items.length / 2)].t, detail };
      } else {
        result.draw = { verdict: 'unsure', reason: '팔꿈치가 조금 낮거나 처지는 것 같아요 — 직접 확인해 주세요.', t: worst.t, detail };
      }
    }
  }

  // ── 앵커: 일정한 고정점에 대는가 → 버티는 순간(각 발 뒷부분) 손이 얼굴(턱·입) 가까이 오고, 발마다 같은 자리인지
  {
    const anchors = real.map((s) => {
      const hold = s.items.slice(Math.floor(s.items.length * 0.6));
      const v = hold.map(({ f }) => {
        const w = f.arms[drawSide].wr;
        return { x: (w.x - f.face.x) / f.S, y: (w.y - f.face.y) / f.S, z: f.world ? ((w.z || 0) - f.face.z) / f.S : 0 };
      });
      const p = { x: median(v.map((a) => a.x)), y: median(v.map((a) => a.y)), z: median(v.map((a) => a.z)) };
      return { ...p, d: Math.hypot(p.x, p.y, p.z), t: hold[Math.floor(hold.length / 2)].t };
    });
    const near = anchors.filter((a) => a.d <= 0.35).length;
    const far = anchors.filter((a) => a.d > 0.55).length;
    const spread = anchors.length >= 2 ? Math.max(std(anchors.map((a) => a.x)), std(anchors.map((a) => a.y)), std(anchors.map((a) => a.z))) : 0;
    const detail = `${anchors.length}발 · 손~얼굴 거리 ${anchors.map((a) => a.d.toFixed(2)).join(', ')}${anchors.length >= 2 ? ` · 위치 차이 ${spread.toFixed(2)}` : ''}`;
    const worst = anchors.reduce((w, a) => (a.d > w.d ? a : w), anchors[0]);
    if (far >= Math.ceil(anchors.length / 2)) {
      result.anchor = { verdict: 'bad', reason: '버틸 때 손이 얼굴(턱)에 닿지 않는 것 같아요.', t: worst.t, detail };
    } else if (anchors.length >= 2 && spread > 0.16) {
      result.anchor = { verdict: 'bad', reason: '발마다 손 대는 자리가 달라요.', t: worst.t, detail };
    } else if (near >= Math.max(1, Math.ceil(anchors.length * 0.8)) && spread <= 0.12) {
      result.anchor = {
        verdict: 'good',
        reason: anchors.length >= 2 ? `${anchors.length}발 모두 손을 얼굴 같은 자리에 대요.` : '손을 얼굴(턱)에 대요. (당긴 장면 1번만 찾음)',
        t: anchors[0].t, detail,
      };
    } else {
      result.anchor = { verdict: 'unsure', reason: '손이 얼굴 근처지만 확실하지 않아요 — 직접 확인해 주세요.', t: worst.t, detail };
    }
  }
  return result;
}
