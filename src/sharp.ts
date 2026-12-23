/** 사진이 흔들렸거나 초점이 안 맞았는지. 명암이 크게 바뀌는 경계가 몇 칸에 걸쳐 바뀌는지로 본다: 또렷하면 한두 칸, 흐리면 여러 칸 */
export const SHARP = 0.24;
const REACH = 6, WEAK = 28;

/** 경계에서 한 칸에 바뀌는 몫. 클수록 또렷하다. 흔들림은 한 방향만 흐리므로 가로와 세로 중 흐린 쪽을 쓴다. 볼 만한 경계가 없으면 null (아주 흐리거나 어두운 사진) */
export function sharpOf(gray: Float32Array, w: number, h: number) {
  const side = (step: number) => {
    const l: [number, number][] = [], pad = REACH + 1;
    for (let y = pad; y < h - pad; y += 2) for (let x = pad; x < w - pad; x++) {
      const i = y * w + x, mid = Math.abs(gray[i + step] - gray[i - step]); if (mid < 6) continue;
      let lo = 255, hi = 0, top = 0;
      for (let k = -REACH; k <= REACH; k++) { const v = gray[i + k * step]; if (v < lo) lo = v; if (v > hi) hi = v; if (k > -REACH) top = Math.max(top, Math.abs(v - gray[i + (k - 1) * step])); }
      if (hi - lo >= WEAK) l.push([hi - lo, top / (hi - lo)]);
    }
    if (l.length < 60) return null;
    // 배경은 일부러 흐릴 수 있으므로 가장 뚜렷한 경계들만 보고, 그중에서도 또렷한 쪽을 쓴다
    const best = l.sort((a, b) => b[0] - a[0]).slice(0, Math.max(60, Math.floor(l.length / 4))).map((x) => x[1]).sort((a, b) => a - b);
    return best[Math.floor(best.length * 0.75)];
  };
  const a = side(1), b = side(w); return a === null || b === null ? a ?? b : Math.min(a, b);
}

/** 사진 가운데 틀 안쪽만 640px로 줄여서 본다. box는 폭과 높이에 대한 비율 */
export async function isBlurry(file: Blob, box = { w: 0.7, h: 0.7 }) {
  let img: ImageBitmap; try { img = await createImageBitmap(file); } catch { return false; }   // 이 기기가 못 여는 형식은 판단하지 않는다
  const sw = img.width * box.w, sh = img.height * box.h, k = Math.min(1, 640 / Math.max(sw, sh)), w = Math.round(sw * k), h = Math.round(sh * k), c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingQuality = "high"; x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h); img.close();
  const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  const v = w > 40 && h > 40 ? sharpOf(g, w, h) : null; return v === null || v < SHARP;
}
