type Edges = { left: number; top: number; bottom: number };

/** トーストが避けるもの。`beside` は左に並べ（投稿ボタン）、`above` は上に載せる（下のバー・入力欄）。 */
export type ToastObstacle = { side: "beside" | "above"; rect: Edges };

/** 画面の下端・右端からトーストまでの距離（px）。 */
export type ToastDock = { bottom: number; right: number };

/** 画面の端と、上に載せる相手から空ける幅。 */
const EDGE_GAP = 12;
/** 左に並べる相手から空ける幅。 */
const BESIDE_GAP = 12;

/**
 * 1 列の画面で、下に出すトーストをどこに置くか。`visibleBottom` はキーボードに隠れていない
 * 部分の下端。
 */
export const toastDock = (
  obstacles: readonly ToastObstacle[],
  viewport: { width: number; height: number; visibleBottom: number },
): ToastDock => {
  const aboveKeyboard = viewport.height - viewport.visibleBottom + EDGE_GAP;
  const beside = obstacles.find((o) => o.side === "beside")?.rect;
  // キーボードの裏に隠れた相手には並べない。空いている幅を使う。
  if (beside && beside.bottom <= viewport.visibleBottom) {
    return {
      bottom: viewport.height - beside.bottom,
      right: viewport.width - beside.left + BESIDE_GAP,
    };
  }
  const tops = obstacles
    .filter((o) => o.side === "above")
    .map((o) => viewport.height - o.rect.top + EDGE_GAP);
  return { bottom: Math.max(aboveKeyboard, ...tops), right: EDGE_GAP };
};
