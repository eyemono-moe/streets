import type { NostrEvent } from "@streets/core/nostr/event";
import {
  type SfxCard as SfxCardData,
  type SfxPack,
  type SfxSong,
  isKnownSfxSound,
} from "@streets/core/nostr/sfx";
import {
  ROLL_HEIGHT,
  ROLL_WIDTH,
  type RollRect,
  songRoll,
} from "@streets/core/view/sfx-score";
import {
  type Component,
  For,
  type JSX,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { locale, plural, t } from "../i18n/locale";
import ListRow from "../lists/ListRow";
import type { EventSize } from "../note/Event";
import { Notice } from "../note/EventFrame";
import Button from "../ui/Button";
import {
  auditionSound,
  auditioningSound,
  playSong,
  playingSong,
  retainSong,
  songElapsed,
  soundKey,
  stopSong,
} from "./sfx-player";

type CardProps = { event: NostrEvent; size: EventSize; card: SfxCardData };

const Chip: Component<{ children: JSX.Element }> = (props) => (
  <span class="c-secondary rounded-1 bg-secondary px-1.5 py-0.5 text-caption">
    {props.children}
  </span>
);

/**
 * `m:ss`。秒の 2 桁は Intl で書く（数字の形はロケールに従う）。長さは切り上げる ——
 * 1 秒に満たない曲が「0:00」になると、空の曲に見える。
 */
const formatSeconds = (value: number, round: "floor" | "ceil") => {
  const total = Math.max(0, Math[round](value));
  const minutes = new Intl.NumberFormat(locale()).format(
    Math.floor(total / 60),
  );
  const seconds = new Intl.NumberFormat(locale(), {
    minimumIntegerDigits: 2,
  }).format(total % 60);
  return `${minutes}:${seconds}`;
};

const rectsPath = (rects: readonly RollRect[]) =>
  rects
    .map(
      (rect) =>
        `M${rect.x.toFixed(1)} ${rect.y.toFixed(1)}h${rect.width.toFixed(1)}v${rect.height.toFixed(1)}h${(-rect.width).toFixed(1)}Z`,
    )
    .join("");

/** 曲の形をひと目で見せる、縦に縮めたピアノロール。 */
const SongRoll: Component<{ song: SfxSong; progress?: number }> = (props) => {
  const roll = createMemo(() => songRoll(props.song));
  return (
    <svg
      viewBox={`0 0 ${ROLL_WIDTH} ${ROLL_HEIGHT}`}
      preserveAspectRatio="none"
      class="block h-9 w-full rounded-2 bg-secondary"
      aria-hidden="true"
    >
      <path
        class="stroke-roll-grid"
        fill="none"
        vector-effect="non-scaling-stroke"
        d={[
          ...roll().bars.map((x) => `M${x.toFixed(1)} 0V${ROLL_HEIGHT}`),
          ...(roll().drumLine === undefined
            ? []
            : [`M0 ${roll().drumLine}H${ROLL_WIDTH}`]),
        ].join("")}
      />
      {/* 1 本目（主旋律）を最後に描いて、重なったときに上へ出す。 */}
      <For each={[...roll().tracks.entries()].reverse()}>
        {([index, track]) => (
          <path
            class={index === 0 ? "fill-accent-5" : "fill-roll-note"}
            d={rectsPath(track.rects)}
          />
        )}
      </For>
      <Show when={props.progress}>
        {(progress) => (
          <line
            class="stroke-accent-5"
            x1={progress() * ROLL_WIDTH}
            x2={progress() * ROLL_WIDTH}
            y1={0}
            y2={ROLL_HEIGHT}
            stroke-width={1.5}
            vector-effect="non-scaling-stroke"
          />
        )}
      </Show>
    </svg>
  );
};

/**
 * 曲の再生欄。再生は押したときだけ始める（ブラウザは操作の前に音を出させないし、
 * 流れてきただけで鳴ると困る）。
 */
const SongPlayer: Component<{ song: SfxSong; playKey: string }> = (props) => {
  const playing = () => playingSong() === props.playKey;
  const [elapsed, setElapsed] = createSignal(0);

  onCleanup(retainSong(props.playKey));

  createEffect(() => {
    if (!playing()) {
      setElapsed(0);
      return;
    }
    let frame = requestAnimationFrame(function tick() {
      setElapsed(songElapsed(props.playKey) ?? 0);
      frame = requestAnimationFrame(tick);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });

  return (
    <div class="flex flex-col gap-1.5">
      <SongRoll
        song={props.song}
        progress={playing() ? elapsed() / props.song.seconds : undefined}
      />
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          icon={
            playing()
              ? "i-material-symbols:stop-rounded"
              : "i-material-symbols:play-arrow-rounded"
          }
          onClick={() =>
            playing() ? stopSong() : playSong(props.playKey, props.song)
          }
        >
          {playing() ? t("sfx.song.stop") : t("sfx.song.play")}
        </Button>
        <span class="c-secondary text-caption tabular-nums">
          {t("sfx.song.time", {
            elapsed: formatSeconds(elapsed(), "floor"),
            total: formatSeconds(props.song.seconds, "ceil"),
          })}
        </span>
      </div>
      <div class="flex flex-wrap gap-1">
        <Chip>{t("sfx.song.bpm", { bpm: props.song.bpm })}</Chip>
        <Chip>{plural("sfx.song.tracks", props.song.tracks.length)}</Chip>
        <Show when={props.song.loop}>
          <Chip>{t("sfx.song.loop")}</Chip>
        </Show>
      </div>
    </div>
  );
};

/** パックの音を 1 つずつ試聴するボタン。名前はパックが付けたまま出す。 */
const PackSounds: Component<{ pack: SfxPack; playKey: string }> = (props) => (
  <div class="flex flex-col gap-1.5">
    <div class="flex flex-wrap gap-1.5">
      <For each={props.pack.sounds}>
        {(sound) => {
          const sounding = () =>
            auditioningSound() === soundKey(props.playKey, sound);
          return (
            <Button
              size="sm"
              icon={
                sounding()
                  ? "i-material-symbols:volume-up-rounded"
                  : "i-material-symbols:play-arrow-rounded"
              }
              aria-label={t("sfx.pack.audition", { name: sound.name })}
              title={
                isKnownSfxSound(sound.name)
                  ? t(`sfx.soundName.${sound.name}`)
                  : undefined
              }
              onClick={() => auditionSound(props.playKey, props.pack, sound)}
            >
              {sound.name}
            </Button>
          );
        }}
      </For>
    </div>
    <div class="flex flex-wrap gap-1">
      <Chip>{plural("sfx.pack.sounds", props.pack.sounds.length)}</Chip>
      <Chip>{t(`sfx.wave.${props.pack.wave}`)}</Chip>
    </div>
  </div>
);

/**
 * nokakoi の効果音パック・曲（kind:30078 の sfx-pack / sfx-song）。
 * 題名の下の作った人の横に、仕組みの名前（sfx-song など）をそのまま出す ——
 * 作った側のギャラリーやスタジオで、同じ名前で探せる。
 */
const SfxCard: Component<CardProps> = (props) => (
  <ListRow
    event={props.event}
    size={props.size}
    title={props.card.title}
    icon={
      props.card.type === "song"
        ? "i-material-symbols:music-note-rounded"
        : "i-material-symbols:graphic-eq-rounded"
    }
    count={props.card.type === "song" ? "sfx-song" : "sfx-pack"}
  >
    <Switch>
      <Match when={props.card.status === "withdrawn"}>
        <Notice>{t("sfx.withdrawn")}</Notice>
      </Match>
      <Match when={props.card.status === "invalid"}>
        <Notice>{t("sfx.invalid")}</Notice>
      </Match>
      <Match
        when={
          props.card.type === "song" &&
          props.card.status === "ready" &&
          props.card.value
        }
      >
        {(song) => <SongPlayer song={song()} playKey={props.event.id} />}
      </Match>
      <Match
        when={
          props.card.type === "pack" &&
          props.card.status === "ready" &&
          props.card.value
        }
      >
        {(pack) => <PackSounds pack={pack()} playKey={props.event.id} />}
      </Match>
    </Switch>
  </ListRow>
);

export default SfxCard;
