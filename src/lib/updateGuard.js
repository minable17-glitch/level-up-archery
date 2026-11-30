// 새 버전이 배포되면 앱을 새로고침해서 바로 바꾸는데, 영상을 찍거나 올리는 중에
// 새로고침되면 그 영상이 날아간다. 그동안은 새로고침을 미뤘다가 끝나면 한다.
let holds = 0;
let pending = false;

export function requestReload() {
  if (holds > 0) { pending = true; return; }
  window.location.reload();
}

/** 촬영·업로드를 시작할 때 부르고, 끝나면 돌려받은 함수를 부른다. */
export function holdReload() {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds === 0 && pending) { pending = false; window.location.reload(); }
  };
}
