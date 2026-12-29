import type { EventLookup } from "@streets/core/read/lookups";
import { formatEventTimeFull } from "@streets/core/view/format-time";
import { type Component, Match, Show, Switch } from "solid-js";
import { locale, t } from "../i18n/locale";
import Event from "../note/Event";
import { EmbeddedProvider } from "./embedded";

/** ほかのサイトに貼った投稿 1 件。`href` は「Streets で開く」の行き先。 */
const EmbedCard: Component<{
  lookup: EventLookup;
  href: string;
  ref?: (element: HTMLDivElement) => void;
}> = (props) => {
  const event = () =>
    props.lookup.phase === "found" ? props.lookup.event : undefined;
  return (
    <EmbeddedProvider value={true}>
      <div
        ref={props.ref}
        class="c-primary w-full max-w-[550px] overflow-hidden rounded-3 border border-control bg-primary font-sans"
      >
        <Switch>
          <Match when={event()} keyed>
            {(event) => <Event event={event} size="normal" />}
          </Match>
          <Match when={props.lookup.phase === "missing"}>
            <p class="c-secondary flex items-center gap-2 px-3 py-6 text-body">
              <span
                class="i-material-symbols:error-outline-rounded size-5 shrink-0"
                aria-hidden="true"
              />
              {t("embed.missing")}
            </p>
          </Match>
          <Match when={true}>
            <p class="c-secondary px-3 py-6 text-body">{t("embed.loading")}</p>
          </Match>
        </Switch>
        <div class="flex items-center gap-3 border-control border-t px-3 py-2.5 text-caption">
          <Show when={event()}>
            {(event) => {
              const at = () => new Date(event().created_at * 1000);
              return (
                <time class="c-secondary" datetime={at().toISOString()}>
                  {formatEventTimeFull(at(), locale())}
                </time>
              );
            }}
          </Show>
          <a
            href={props.href}
            target="_blank"
            rel="noopener"
            class="ml-auto flex items-center gap-1 c-accent-5 font-600 hover:underline"
          >
            {t("embed.open")}
            <span
              class="i-material-symbols:open-in-new-rounded size-4 shrink-0"
              aria-hidden="true"
            />
          </a>
        </div>
      </div>
    </EmbeddedProvider>
  );
};

export default EmbedCard;
