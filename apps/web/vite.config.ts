import { execFileSync } from "node:child_process";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { devtools } from "@tanstack/devtools-vite";
import { visualizer } from "rollup-plugin-visualizer";
import UnoCSS from "unocss/vite";
import solid from "vite-plugin-solid";
import type { Plugin, PreviewServer, ViteDevServer } from "vite-plus";
import { defineConfig, lazyPlugins } from "vite-plus";
import { unicodeEmojis } from "./emoji-data-plugin";
import { releaseNotes } from "./release-notes-plugin";

const commitSha = (): string => {
  const provided = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (provided) return provided.slice(0, 12);
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
};

/**
 * Sentry へソースマップを送る。送り先の鍵（`SENTRY_AUTH_TOKEN`）が無ければ
 * 何もしない —— 手元のビルドや、鍵を持たない CI でも落ちないようにする。
 * 鍵と組織名は `VITE_` を付けない。付けると画面側へ混ざってしまう。
 */
const sentryUpload = (release: string) => {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  const org = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  if (!authToken || !org || !project) return [];
  return [
    sentryVitePlugin({
      authToken,
      org,
      project,
      // 画面側が送る `release` と同じ名前にしないと、送ったマップが結び付かない。
      release: { name: release },
      sourcemaps: {
        // 送ったあとは配らない。ソースが誰からでも読めてしまう。
        filesToDeleteAfterUpload: ["./dist/**/*.js.map"],
      },
      // 送れなくてもデプロイは続ける（読みにくいスタックのまま出る）。
      errorHandler: (error) => {
        console.warn("Sentry へソースマップを送れませんでした", error.message);
      },
    }),
  ];
};

/**
 * `vp run @streets/web#build:analyze` のときだけ、チャンクの中身を面積で描いた図を `stats/` に出す。
 * `dist` に置くと、そのまま本番に配られてしまう。
 */
const analyze = (mode: string) =>
  mode === "analyze"
    ? [
        visualizer({
          filename: "stats/chunks.html",
          template: "treemap",
          gzipSize: true,
          brotliSize: true,
        }),
      ]
    : [];

/**
 * 配る JS の頭に、ライセンスの在りかを書く。縮めた後に足すので消えない。
 * 先読みの一覧（`__vite__mapDeps`）を持つチャンクでは、Vite がその前に差し込むので 2 行目になる。
 */
const LICENSE_BANNER = "/*! Licenses of bundled dependencies: /license.md */";

/**
 * 共有の受け口（Service Worker）を `/sw.js` に出す。Service Worker が受け持てるのは
 * 置いた場所より下だけなので、ほかのチャンクのように `assets/` へ置けず、名前に
 * ハッシュも付けられない（登録する側が名前を知っている必要がある）。
 */
const shareWorker = (): Plugin => ({
  name: "streets:share-worker",
  apply: "build",
  buildStart() {
    this.emitFile({
      type: "chunk",
      id: "/src/share/sw.ts",
      fileName: "sw.js",
    });
  },
});

/**
 * 手元の `vp dev` で、埋め込みのページを本番と同じ URL（`/embed/nevent1…`）で開けるように
 * する。本番では Worker（workers/app）が同じことをする。
 */
const embedPage = (): Plugin => {
  const serve = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.startsWith("/embed/")) {
        const query = request.url.split("?")[1];
        request.url = `/embed.html${query ? `?${query}` : ""}`;
      }
      next();
    });
  };
  return {
    name: "streets:embed-page",
    configureServer: serve,
    configurePreviewServer: serve,
  };
};

/**
 * 貼った先のページで動くスクリプトを `/embed.js` に出す。貼られた HTML が名前を知って
 * いるので、ハッシュを付けられない。`type="module"` を付けずに読まれるので、ほかの
 * チャンクを import する形になったら落とす（貼った先すべてで動かなくなる）。
 */
const embedScript = (): Plugin => ({
  name: "streets:embed-script",
  apply: "build",
  buildStart() {
    this.emitFile({
      type: "chunk",
      id: "/src/embed/embed-script.ts",
      fileName: "embed.js",
    });
  },
  generateBundle(_options, bundle) {
    const chunk = bundle["embed.js"];
    if (
      chunk?.type !== "chunk" ||
      chunk.imports.length + chunk.dynamicImports.length + chunk.exports.length
    ) {
      this.error("embed.js は 1 つのファイルに収まっていなければならない");
    }
    // 包まないと、縮めた変数名（`e`・`t` など）が貼った先のグローバル変数を上書きする。
    chunk.code = `(()=>{${chunk.code}\n})();\n`;
  },
});

const commit = commitSha();

/**
 * Sentry の release の名前。タグのビルドは版の名前（`v1.5.1`）にし、Sentry の
 * 画面で版ごとの数字を読めるようにする。それ以外はコミットで区別する。
 */
const release =
  process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME
    ? process.env.GITHUB_REF_NAME
    : commit;

/**
 * 埋め込みのページは `--mode embed` で別にビルドし、アプリの `dist` に足す。1 回のビルドに
 * 入口を 2 つ並べると、共有する部分の切り分けが変わり、アプリが最初に読む JS が増える。
 */
export default defineConfig(({ mode }) => {
  const embed = mode === "embed";
  return {
    define: {
      "import.meta.env.VITE_COMMIT_SHA": JSON.stringify(commit),
      "import.meta.env.VITE_SENTRY_RELEASE": JSON.stringify(release),
      // Sentry から、使っていない機能（デバッグ出力）を落とす。
      __SENTRY_DEBUG__: "false",
    },
    plugins: lazyPlugins(() => [
      ...devtools(),
      UnoCSS(),
      solid(),
      releaseNotes(),
      unicodeEmojis(),
      embedPage(),
      ...(embed ? [embedScript()] : [shareWorker(), ...sentryUpload(release)]),
      ...analyze(mode),
    ]),
    // Worker は別にまとめられ、`build.rolldownOptions` が届かない。
    worker: { rolldownOptions: { output: { postBanner: LICENSE_BANNER } } },
    build: {
      // Vite 7 以降の既定（Baseline Widely Available）と同じ。Vite 6 の既定では
      // core のクラスの private フィールド（`#events` など）が WeakMap の呼び出しに
      // 書き換えられ、イベントを読むたびに余計な手間がかかる。
      target: ["chrome107", "edge107", "firefox104", "safari16"],
      // 送るときだけ作る。配らずに消すので、公開されるものは変わらない。
      sourcemap: !embed && Boolean(process.env.SENTRY_AUTH_TOKEN),
      emptyOutDir: !embed,
      copyPublicDir: !embed,
      // 同梱した依存のライセンスを、ほかの静的ファイルと並べて `/license.md` で配る。
      // 埋め込みの依存はアプリの一部なので、アプリの一覧を上書きさせない。
      license: embed ? false : { fileName: "license.md" },
      rolldownOptions: {
        ...(embed ? { input: "embed.html" } : {}),
        output: { postBanner: LICENSE_BANNER },
      },
    },
    server: {
      port: 5173,
      // 本番では Worker（workers/app）が受ける /api を、`wrangler dev` へ渡す。
      // ルートの `vp run dev` が両方を立ち上げる。
      proxy: { "/api": "http://localhost:8787" },
    },
  };
});
