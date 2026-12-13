import {
  defineConfig,
  presetIcons,
  presetTypography,
  presetUno,
  transformerVariantGroup,
} from "unocss";

interface Colors {
  [key: string]: (Colors & { DEFAULT?: string }) | string;
}

/**
 * `ui` の段の色。明るさだけ `--ui-contrast`（設定のコントラスト。標準は 1）で動かす。
 * 背景の明るさ `--ui-pivot`（ライトは白、ダークは `ui-950`）を中心に、距離を倍率で広げる・狭める。
 * 中間の 0.5 を軸にすると、ライトで `ui-50`〜`200`（区切り線や薄い面）が白に溶け、背景との差が
 * 逆に縮む。標準（1）では pivot + (L - pivot) = L で、元の色と変わらない。
 *
 * `--ui-lift`（設定の背景の明るさ）は、中心を文字の側の端 `--ui-end`（ライトは黒、ダークは白）へ
 * その割合だけ寄せ、中心からの距離を同じ割合で縮める。端の位置は動かないので、背景だけが動き、
 * 文字はほぼ今の明るさに残る。コントラストを下げるのと違い、背景そのものが動く。
 * 段ごとに変数を持たず式を 1 か所にして、段どうしの順序が崩れないようにする。
 */
const uiStep = (lightness: number, chroma: number, alpha = true) =>
  `oklch(from var(--theme-ui-color) clamp(0, calc(var(--ui-pivot, 1) + (var(--ui-end, 0) - var(--ui-pivot, 1)) * var(--ui-lift, 0) + (${lightness} - var(--ui-pivot, 1)) * (1 - var(--ui-lift, 0)) * var(--ui-contrast, 1)), 1) calc(${chroma} * c / 0.37) h${alpha ? " / <alpha-value>" : ""})`;

const colors: Colors = {
  // l: unocssのgray系を除いた色のlの平均値
  // c: unocssのgray系を除いた色のcの平均値を大きめに調整した値
  // see: https://github.com/unocss/unocss/blob/75fd665273ff7f2ffb16be8841f7fcd89c9b27a5/packages/preset-mini/src/_theme/colors.ts#L15-L327
  accent: {
    50: "oklch(from var(--theme-accent-color) 0.9558 0.018 h / <alpha-value>)",
    100: "oklch(from var(--theme-accent-color) 0.9311 0.05 h / <alpha-value>)",
    200: "oklch(from var(--theme-accent-color) 0.8882 0.09 h / <alpha-value>)",
    300: "oklch(from var(--theme-accent-color) 0.8298 0.14 h / <alpha-value>)",
    400: "oklch(from var(--theme-accent-color) 0.7388 0.195 h / <alpha-value>)",
    500: "oklch(from var(--theme-accent-color) 0.6487 0.24 h / <alpha-value>)",
    600: "oklch(from var(--theme-accent-color) 0.5653 0.235 h / <alpha-value>)",
    700: "oklch(from var(--theme-accent-color) 0.4907 0.22 h / <alpha-value>)",
    800: "oklch(from var(--theme-accent-color) 0.4196 0.185 h / <alpha-value>)",
    900: "oklch(from var(--theme-accent-color) 0.3679 0.15 h / <alpha-value>)",
    950: "oklch(from var(--theme-accent-color) 0.2684 0.11 h / <alpha-value>)",
  },
  accentOriginal: "var(--theme-accent-color)",

  // l: unocssのslateのLと同じ値
  // c: unocssのslateのcと同じ値 * --theme-ui-colorのcの値(cの最大値は約0.37)
  ui: {
    // ライトの背景。白も段の式に通さないと、背景の明るさの設定で動かない。
    0: uiStep(1, 0),
    50: uiStep(0.9841, 0.0033),
    100: uiStep(0.9682, 0.0068),
    200: uiStep(0.9287, 0.0125),
    300: uiStep(0.8689, 0.0198),
    400: uiStep(0.7106, 0.035),
    500: uiStep(0.5543, 0.0406),
    600: uiStep(0.4455, 0.0374),
    700: uiStep(0.3716, 0.0391),
    800: uiStep(0.2794, 0.0368),
    900: uiStep(0.2076, 0.0398),
    950: uiStep(0.1287, 0.0405),
  },
  uiOriginal: "var(--theme-ui-color)",

  // 意味を持つ色。Penpot の Color Mode の text.danger・bg.danger.subtle・status.*。
  // テーマ色から作らない（アクセントを変えても、危険や成功の色は変わらない）。
  // ライト／ダークの値は preflight の変数に置き、UI からは色の値を書かずにこの名前で使う。
  danger: {
    DEFAULT: "var(--color-danger)",
    subtle: "var(--color-danger-subtle)",
  },
  status: {
    ok: "var(--color-status-ok)",
    warn: "var(--color-status-warn)",
    off: "var(--color-status-off)",
  },
  // タイムスリップのカラムの設定に置く、時刻の表示板。機械の表示なので、テーマに
  // よらず暗い板に光る数字で描く。
  "time-circuit": {
    panel: "var(--color-time-circuit-panel)",
    destination: "var(--color-time-circuit-destination)",
    present: "var(--color-time-circuit-present)",
    departed: "var(--color-time-circuit-departed)",
  },
};

// assign default color and add color shortcuts
for (const color of Object.values(colors)) {
  if (typeof color !== "string" && color !== undefined) {
    color.DEFAULT = color.DEFAULT || (color[400] as string);
    for (const key of Object.keys(color)) {
      const short = +key / 100;
      if (short === Math.round(short)) {
        color[short] = color[key];
      }
    }
  }
}

export default defineConfig({
  // 既定では .ts を読まない。クラス名を .ts に書くと（column-meta.ts のアイコンなど）、
  // 同じ名前がどこかの .tsx に無い限り CSS が作られず、黙って消える。
  content: {
    pipeline: {
      include: [/\.([jt]sx?|mdx?|html)($|\?)/],
      // 依存の圧縮済みのコード（`m$1(n,l)` など）をクラス名と読み違え、壊れた CSS を作る。
      exclude: [
        /[\\/]node_modules[\\/]/,
        /\.(css|postcss|sass|scss|less|styl)($|\?)/,
      ],
    },
  },
  presets: [
    // dark: は `.dark` クラスで効かせる。OS 設定・ライト・ダークのどれに従うかはアプリが theme.ts で決める。
    presetUno(),
    presetIcons({
      autoInstall: true,
      collections: {
        streets: {
          logo: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" fill="none"><g clip-path="url(#a)"><path fill="url(#b)" d="M68.478 252.326c-31.242-31.242-31.242-81.895 0-113.137L186.706 20.961c3.169-3.169 4.753-4.753 6.579-5.346a8 8 0 0 1 4.945 0c1.826.593 3.41 2.177 6.578 5.346l38.467 38.466c3.168 3.168 4.752 4.752 5.346 6.579a8 8 0 0 1 0 4.944c-.594 1.827-2.178 3.411-5.346 6.58z"/><g clip-path="url(#c)"><path fill="#B58CD6" d="m68.478 252.326 56.569-56.569 11.313 11.314-56.568 56.569z"/></g><path fill="url(#d)" d="M79.792 263.64 207.07 136.36c31.242-31.242 81.895-31.242 113.137 0L192.929 263.64c-31.242 31.242-81.895 31.242-113.137 0"/><g clip-path="url(#e)"><path fill="#B58CD6" d="m263.64 192.929 56.569-56.569 11.313 11.314-56.568 56.569z"/></g><path fill="url(#f)" d="M156.725 340.573c-3.168-3.168-4.752-4.752-5.346-6.579a8 8 0 0 1 0-4.944c.594-1.827 2.178-3.411 5.346-6.579l174.797-174.797c31.242 31.242 31.242 81.895 0 113.137L213.294 379.039c-3.169 3.169-4.753 4.753-6.579 5.346a8 8 0 0 1-4.944 0c-1.827-.593-3.411-2.177-6.579-5.346z"/></g><defs><linearGradient id="b" x1="40.194" x2="224.042" y1="224.042" y2="40.194" gradientUnits="userSpaceOnUse"><stop stop-color="#661FA0"/><stop offset="1" stop-color="#8340BB"/></linearGradient><linearGradient id="d" x1="108.076" x2="291.924" y1="291.924" y2="108.076" gradientUnits="userSpaceOnUse"><stop stop-color="#661FA0"/><stop offset="1" stop-color="#8340BB"/></linearGradient><linearGradient id="f" x1="175.958" x2="359.806" y1="359.806" y2="175.958" gradientUnits="userSpaceOnUse"><stop stop-color="#661FA0"/><stop offset="1" stop-color="#8340BB"/></linearGradient><clipPath id="a"><path fill="#fff" d="M11.91 195.757 195.757 11.909 388.09 204.242 204.243 388.09z"/></clipPath><clipPath id="c"><path fill="#fff" d="M68.478 252.326 252.326 68.478l11.314 11.314L79.792 263.64z"/></clipPath><clipPath id="e"><path fill="#fff" d="M136.36 320.208 320.208 136.36l11.313 11.314-183.847 183.848z"/></clipPath></defs></svg>',
        },
      },
    }),
    presetTypography(),
  ],
  theme: {
    fontFamily: {
      sans: '"Noto Sans JP", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
    },
    colors,
    /*
      動きは短く、始まりを速く終わりを緩める。要素が「どこから来たか」だけを
      見せ、待たせない。`prefers-reduced-motion` では preflight で 0ms に落とす。
    */
    animation: {
      keyframes: {
        "fade-in": "{from{opacity:0}to{opacity:1}}",
        "fade-out": "{from{opacity:1}to{opacity:0}}",
        "pop-in":
          "{from{opacity:0;transform:scale(0.97) translateY(-4px)}to{opacity:1;transform:none}}",
        "pop-out":
          "{from{opacity:1;transform:none}to{opacity:0;transform:scale(0.98)}}",
        // Ark UI の Collapsible が測った高さ。閉じている間は 0。
        "collapse-down": "{from{height:0}to{height:var(--height)}}",
        "collapse-up": "{from{height:var(--height)}to{height:0}}",
        "collapse-right": "{from{width:0}to{width:var(--width)}}",
        "collapse-left": "{from{width:var(--width)}to{width:0}}",
        "stack-in":
          "{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}",
        // その場で消える。transform を書かないので、位置は Drawer が inline で当てている
        // transform（スワイプで引き下げた位置）のまま動かない。var() で位置を書き写さない ——
        // iOS の WebKit は var() を含むキーフレームを合成の層だけで動かせず、指を離した後に飛ぶ。
        "stack-out": "{from{opacity:1}to{opacity:0}}",
        // 狭い画面で下のバーから開くパネル。下から上がり、閉じるときは下へ下がる。
        "sheet-up": "{from{transform:translateY(100%)}to{transform:none}}",
        "sheet-down": "{from{transform:none}to{transform:translateY(100%)}}",
        // Ark UI の Drawer で開くシートの閉じる動き。スワイプで閉じたとき、Drawer は引き下げた
        // 位置を --drawer-translate-y に置く。from を transform:none にすると、離した瞬間に元の
        // 高さへ戻ってから下がる。引き下げた位置から下へ抜ける。
        "drawer-down":
          "{from{transform:translate3d(0,var(--drawer-translate-y,0px),0)}to{transform:translateY(100%)}}",
        // 開く動きも、止める高さ（snap point）で終える。to を transform:none にすると、
        // 低い位置で止めるシートが上端まで上がってから下がる。
        "drawer-up":
          "{from{transform:translateY(100%)}to{transform:translate3d(0,var(--drawer-translate-y,0px),0)}}",
        // 閉じようとしたが閉じられないとき、止めている理由の場所を揺らして示す。
        // 押せば開くことを、止まったまま気づかせるための小さな揺れ。
        "nudge-up":
          "{0%,50%,100%{transform:none}25%{transform:translateY(-3px)}}",
        // 1 行に収まらない文を流す。同じ文を 2 つ並べ、ちょうど 1 つ分ずらして継ぎ目を消す。
        marquee: "{from{transform:none}to{transform:translateX(-50%)}}",
        // 聴いている曲の印の棒。棒ごとに始まりをずらして、波に見せる。
        "status-wave": "{0%,100%{transform:none}50%{transform:scaleY(0.4)}}",
        // 紹介のカラムで、カラムを掴んで 1 つ右へ動かし、また戻す様子。掴んだカラム（carry）と、
        // 場所を空けるカラム（make-way）を同じ長さで回す。動きを減らす設定では長さが 0ms になり、
        // fill-mode を付けていないので、動かす前の並びのまま止まって見える。
        "demo-carry":
          "{0%,10%{transform:none}18%{transform:translateY(-4px) scale(1.04)}38%{transform:translate(calc(100% + 0.375rem),-4px) scale(1.04)}45%,60%{transform:translateX(calc(100% + 0.375rem))}68%{transform:translate(calc(100% + 0.375rem),-4px) scale(1.04)}88%{transform:translateY(-4px) scale(1.04)}95%,100%{transform:none}}",
        "demo-make-way":
          "{0%,22%{transform:none}38%,72%{transform:translateX(calc(-100% - 0.375rem))}88%,100%{transform:none}}",
        shake:
          "{0%,100%{transform:none}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}",
      },
      durations: {
        "fade-in": "120ms",
        "fade-out": "100ms",
        "pop-in": "140ms",
        "pop-out": "100ms",
        "collapse-down": "160ms",
        "collapse-up": "140ms",
        "collapse-right": "160ms",
        "collapse-left": "140ms",
        "stack-in": "180ms",
        "stack-out": "140ms",
        "sheet-up": "180ms",
        "sheet-down": "140ms",
        "drawer-down": "140ms",
        "drawer-up": "180ms",
        // 開閉ではなく注意を引く動きなので、開閉の 100〜180ms より長く取る。
        shake: "320ms",
        "nudge-up": "1800ms",
        // marquee の長さは文の幅で決まるので、置く側が inline で当てる。
        "status-wave": "1200ms",
        "demo-carry": "6s",
        "demo-make-way": "6s",
      },
      timingFns: {
        "fade-in": "ease-out",
        // 消える側は最後の状態で止める。止めないと、取り除かれるまでの 1 フレームで元の見た目に戻ってちらつく。
        "fade-out": "ease-in both",
        "pop-in": "cubic-bezier(0.16, 1, 0.3, 1)",
        "pop-out": "ease-in both",
        "collapse-down": "cubic-bezier(0.16, 1, 0.3, 1)",
        "collapse-up": "ease-in both",
        "collapse-right": "cubic-bezier(0.16, 1, 0.3, 1)",
        "collapse-left": "ease-in both",
        "stack-in": "cubic-bezier(0.16, 1, 0.3, 1)",
        "stack-out": "ease-in both",
        "sheet-up": "cubic-bezier(0.16, 1, 0.3, 1)",
        "sheet-down": "ease-in both",
        "drawer-down": "ease-in both",
        "drawer-up": "cubic-bezier(0.16, 1, 0.3, 1)",
        shake: "ease-out",
        "nudge-up": "ease-in-out",
        marquee: "linear",
        "status-wave": "ease-in-out",
        "demo-carry": "ease-in-out",
        "demo-make-way": "ease-in-out",
      },
      counts: {
        "nudge-up": "infinite",
        marquee: "infinite",
        "status-wave": "infinite",
        "demo-carry": "infinite",
        "demo-make-way": "infinite",
      },
    },
  },
  rules: [
    /*
      画面の外にあるノートの描画を飛ばす。デッキは数万要素になるので、テーマ色を
      変えたときのように木全体のスタイル計算が走ると、見えている分だけを計算する
      場合の 4 倍ほどかかる。`auto` は一度描いた高さを覚えるので、スクロール位置は
      ずれない（まだ描いていない分だけ 160px と見積もる）。仮想スクロールの行の中
      では preflight で打ち消す。
    */
    [
      "offscreen-skip",
      {
        "content-visibility": "auto",
        "contain-intrinsic-size": "auto 160px",
      },
    ],
    /*
      高さだけ決めて幅を画像に任せる絵文字は、読み込むまで幅が 0 で、読み込んだ
      ときに後ろの文字が押し出される。絵文字のタグは画像の大きさを持たないので
      width/height を書けない。読み込むまでは正方形で場所を取り、読み込んだら
      画像の縦横比に従う（多くの絵文字は正方形なので動かない）。
    */
    ["aspect-pending-square", { "aspect-ratio": "auto 1 / 1" }],
  ],
  shortcuts: [
    {
      // text size
      // v1 の 3 段の型スケール (19/15/13)。v0 の 18/16/14 から詰めてある ——
      // マルチカラムでは 1 列に入る情報量が体験を決めるので、本文と補助情報の
      // 差を保ったまま全体を 1px ずつ落としている。
      "text-h3": "text-[19px]",
      "text-body": "text-[15px]",
      "text-caption": "text-[13px]",

      // ホーム画面から開いたときや横向きで、ノッチやホームバーに隠れる分を空ける。
      // index.html の viewport に viewport-fit=cover があるときだけ 0 でなくなる。
      "safe-pad-x":
        "pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
      "safe-pad":
        "safe-pad-x pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
      "safe-margin-x":
        "ml-[env(safe-area-inset-left)] mr-[env(safe-area-inset-right)]",

      // text color
      "c-primary": "c-ui-9 dark:c-ui-1",
      "c-secondary": "c-ui-6 dark:c-ui-4",
      "text-link":
        "text-accent-5 visited:text-accent-8 dark:text-accent-5 dark:visited:text-accent-4 hover:underline",

      // background color
      "bg-accent-primary": "bg-accent-5",
      "bg-accent-hover": "bg-accent-6",
      "bg-accent-active": "bg-accent-7",

      "bg-primary": "bg-ui-0 dark:bg-ui-950",
      "bg-secondary": "bg-ui-1 dark:bg-ui-8",
      "bg-tertiary": "bg-ui-2 dark:bg-ui-7",
      // 本文の途中に置く引用。本文の面（bg-primary）からごくわずかに浮かせる。
      "bg-quote": "bg-ui-1 dark:bg-ui-9",
      "bg-quote-hover": "bg-ui-2 dark:bg-ui-8",

      "bg-alpha-hover": "bg-ui-2/20 dark:bg-ui-7/20",
      "bg-alpha-active": "bg-ui-2/40 dark:bg-ui-7/40",

      // 開いた面（ダイアログ・シート・ツアー）の後ろを暗くする幕。ライトでも暗くする。
      "bg-scrim": "bg-ui-950/40",
      // 重ねたカラムの下の段。カラムの中だけなので、画面全体の幕より薄くする。
      "bg-scrim-subtle": "bg-ui-950/25",
      // 画像を大きく見せる間。写真のまわりを暗くして、色を見やすくする。
      "bg-scrim-strong": "bg-ui-950/90",
      // 画像や動画の上に載せる面。上の文字は c-white。
      "bg-overlay": "bg-ui-950/60",
      "bg-overlay-hover": "bg-ui-950/80",
      // シートや重ねたカラムを、つまんで下ろすためのハンドル。
      "bg-grabber": "bg-ui-3 dark:bg-ui-6",

      // 背景（bg-primary）と同じ色。重なったアイコンの縁や、背景の上に切り抜いて置く面に使う。
      "border-page": "b-ui-0 dark:b-ui-950",
      "ring-page": "ring-ui-0 dark:ring-ui-950",
      "fill-page": "fill-ui-0 dark:fill-ui-950",
      "stroke-page": "stroke-ui-0 dark:stroke-ui-950",
      // 畳んだ本文の下端を、背景へ溶かす。
      "fade-to-page":
        "bg-gradient-to-b from-ui-0/0 to-ui-0 dark:from-ui-950/0 dark:to-ui-950",

      // 進み具合の輪の溝。bg-tertiary（スライダーの溝）と同じ色。
      "stroke-tertiary": "stroke-ui-2 dark:stroke-ui-7",

      // 絵（はじめの案内の図・ステータスの吹き出し）の線と面。
      "stroke-diagram": "stroke-ui-3 dark:stroke-ui-6",
      "stroke-diagram-node": "stroke-ui-4 dark:stroke-ui-5",
      "fill-badge": "fill-ui-3 dark:fill-ui-7",
      "fill-badge-mark": "fill-ui-5 dark:fill-ui-4",
      // 曲のカードの小さなピアノロール。主旋律（1 本目）はアクセント色、ほかはこの色。
      "fill-roll-note": "fill-ui-5 dark:fill-ui-4",
      "stroke-roll-grid": "stroke-ui-2 dark:stroke-ui-7",

      // border color
      // 区切り線と入れ物の枠。背景に溶け込む程度まで抑える。
      "border-primary": "b-ui-1 dark:b-ui-8",
      // 操作する部品（入力欄・ボタン）と浮かぶ面（メニュー・ダイアログ）の枠、
      // bg-secondary の面の中の区切り。border-primary は bg-secondary と同じ段で、
      // そこでは見えなくなる。
      // 区切りと同じ薄さにすると、入力欄の範囲や浮かぶ面の縁が背景に埋もれる。
      "border-control": "b-ui-2 dark:b-ui-7",
      // いくつかから選んでいるもの（色の組み合わせ）の枠。文字と同じ濃さにする。
      "border-selected": "b-ui-9 dark:b-ui-1",

      // motion
      // 開閉する部品の出入り。Ark UI が付ける data-state に合わせる。
      "motion-fade":
        "data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
      // 出どころ（トリガーの位置）から開く。Ark UI が --transform-origin を置く。
      "motion-pop":
        "origin-[var(--transform-origin)] data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
      // 重ねたカラム。Ark UI の Drawer が閉じる動きの終わりを待ってから外す。
      "motion-stack":
        "data-[state=open]:animate-stack-in data-[state=closed]:animate-stack-out",
      "motion-collapse":
        "overflow-hidden data-[state=open]:animate-collapse-down data-[state=closed]:animate-collapse-up",
      "motion-collapse-right":
        "overflow-hidden data-[state=open]:animate-collapse-right data-[state=closed]:animate-collapse-left",
      "motion-sheet":
        "data-[state=open]:animate-sheet-up data-[state=closed]:animate-sheet-down",
      // Ark UI の Drawer の Content に当てる。閉じる動きを、スワイプで引き下げた位置から始める。
      "motion-drawer":
        "data-[state=open]:animate-drawer-up data-[state=closed]:animate-drawer-down",
    },
  ],
  transformers: [transformerVariantGroup()],
  preflights: [
    {
      getCSS: () => `
        * {
          scrollbar-width: thin;
          scrollbar-color: var(--color-scrollbar-thumb) transparent;
          border-color: inherit;
        }
        /*
          OS のスクロールバーを消す。自前のスクロールバー（Ark UI の
          ScrollArea）を重ねる場所で使う —— 消さないと 2 本並ぶ。
        */
        .scrollbar-none {
          scrollbar-width: none;
        }
        .scrollbar-none::-webkit-scrollbar {
          display: none;
        }
        /*
          Ark UI は閉じている部品に hidden 属性を付ける。display を指定する
          ユーティリティ（flex / grid など）が当たっていると打ち消され、
          閉じたはずのメニューが出たままになる。
        */
        [hidden] {
          display: none !important;
        }
        /*
          長押しで画像の保存メニューを出さない（iOS Safari の分。Android は
          src/touch-menu.ts が止める）。メニューを止めると長押しが画像のドラッグに
          なるので、ドラッグも止める。長押しで周りの文字が選ばれるのも止める。
        */
        [data-no-touch-menu],
        [data-no-touch-menu] img {
          -webkit-touch-callout: none;
          -webkit-user-drag: none;
          -webkit-user-select: none;
          user-select: none;
        }
        /*
          仮想スクロールの行は画面から離れると DOM ごと捨てられ、戻ると作り直される。
          作り直した要素は content-visibility: auto の「一度描いた高さ」を持たないので、
          先読みの位置で 160px と測られ、画面に入ると本当の高さに戻る。上へ戻る
          スクロールでは位置の補正が効かず、その差だけ本文が揺れる。画面の外は
          仮想スクロールがすでに DOM から外しているので、ここでは描画を飛ばさない。
        */
        [data-virtual-row] .offscreen-skip {
          content-visibility: visible;
          contain-intrinsic-size: none;
        }
        /*
          アプリの中の重ね順をアプリの中に閉じ込める。ポップアップやダイアログは
          body の末尾へ出すので、z-index を足さなくても DOM の順でアプリより上に乗る。
          （Ark UI の Positioner は z-index を inline で上書きするので、クラスでは効かない）
        */
        #root,
        #storybook-root {
          isolation: isolate;
        }
        /*
          ブラウザの「引っ張って再読み込み」を止める。重ねたカラムを下へ払って
          閉じるとき、そのまま画面ごと読み直されてしまう。タイムラインは自分で
          新着を取るので、読み直す出番は無い。
        */
        html,
        body {
          overscroll-behavior-y: none;
        }
        /*
          iOS は 16px 未満の欄に焦点が移ると画面を拡大し、打ち終えても戻さない。
          指で触る端末でだけ欄の文字を 16px にする。欄ごとの text-body などより
          勝たせるため !important にする。
        */
        @media (pointer: coarse) {
          input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"]),
          textarea,
          select {
            font-size: 16px !important;
          }
        }
        /* 意味を持つ色（theme.colors の danger・status）の値。Penpot の Color Mode。 */
        :root {
          color-scheme: light;
          --color-scrollbar-thumb: ${uiStep(0.8689, 0.0198, false)};
          --ui-pivot: 1;
          --ui-end: 0;
          /* 値は設定から html 要素の style に入る。テーマごとに別の値を持つので、ここで受け直す。 */
          --ui-lift: var(--ui-light-lift, 0);
          --color-danger: #C5221F;
          --color-danger-subtle: #FCE8E6;
          --color-status-ok: #188038;
          --color-status-warn: #E37400;
          --color-status-off: ${uiStep(0.4455, 0.0374, false)};
          --color-time-circuit-panel: #2A2724;
          --color-time-circuit-destination: #FF4D3D;
          --color-time-circuit-present: #4DFF7A;
          --color-time-circuit-departed: #FFB52E;
        }
        .dark {
          color-scheme: dark;
          --color-scrollbar-thumb: ${uiStep(0.3716, 0.0391, false)};
          --ui-pivot: 0.1287;
          --ui-end: 1;
          --ui-lift: var(--ui-dark-lift, 0);
          --color-danger: #F28B82;
          --color-danger-subtle: #3C1F1D;
          --color-status-ok: #81C995;
          --color-status-warn: #FDD663;
          --color-status-off: ${uiStep(0.7106, 0.035, false)};
        }
        @media (prefers-reduced-motion) {
          * {
            animation-duration: 0ms !important;
            transition-duration: 0ms !important;
          }
        }
      `,
    },
  ],
});
