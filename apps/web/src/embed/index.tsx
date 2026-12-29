import { embedTargetOfPath } from "@streets/core/embed/embed-path";
import { EMBED_SEED_ID, parseEmbedSeed } from "@streets/core/embed/embed-seed";
import { QueryClientProvider } from "@tanstack/solid-query";
import { render } from "solid-js/web";
import { locale } from "../i18n/locale";
import { createAppQueryClient } from "../query-client";
import { applyColorScheme } from "../theme";
import EmbedScreen from "./EmbedScreen";
import "@unocss/reset/tailwind-compat.css";
import "virtual:uno.css";

// アプリで選んだテーマではなく、貼った先のページと同じく読む人の OS の設定に合わせる。
applyColorScheme("system");
document.documentElement.lang = locale();

render(
  () => (
    <QueryClientProvider client={createAppQueryClient()}>
      <EmbedScreen
        target={embedTargetOfPath(window.location.pathname)}
        seed={parseEmbedSeed(
          document.getElementById(EMBED_SEED_ID)?.textContent,
        )}
      />
    </QueryClientProvider>
  ),
  document.getElementById("root")!,
);
