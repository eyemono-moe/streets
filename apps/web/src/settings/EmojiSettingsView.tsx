import { Collapsible } from "@ark-ui/solid/collapsible";
import { PRESETS, styleOfPreset } from "@streets/core/emoji-maker/style";
import {
  type CustomEmoji,
  EMOJI_SET_KIND,
  type EmojiSetRef,
} from "@streets/core/nostr/emoji";
import { encodeNaddr } from "@streets/core/nostr/nip19";
import type { ReactionInput } from "@streets/core/nostr/reaction";
import {
  emojiShortcodeFromFileName,
  isEmojiShortcode,
} from "@streets/core/settings/emoji-list";
import type { EmojiSet } from "@streets/core/settings/emoji-set";
import {
  type Component,
  For,
  type JSX,
  Show,
  createSignal,
  onCleanup,
} from "solid-js";
import { useAppWindow } from "../app-window";
import {
  EmojiGrid,
  EmojiPreview,
  EmojiSetHeading,
} from "../emoji/EmojiSetParts";
import { MakerDialog } from "../emoji/lazy-emoji-picker";
import { t } from "../i18n/locale";
import { onceTrue } from "../lazy-part";
import { NoUploadServerError, useUploader } from "../media/uploader";
import { useDispatch } from "../ui-events";
import Button, { ButtonLink } from "../ui/Button";
import IconButton from "../ui/IconButton";
import SegmentedControl from "../ui/SegmentedControl";
import { textInputClass } from "../ui/TextField";
import DefaultReactionField from "./DefaultReactionField";
import SettingsSection from "./SettingsSection";

/** 参照しているセット 1 つ。中身がまだ届いていないこともある。 */
export type EmojiSetRow = {
  ref: EmojiSetRef;
  set: EmojiSet | undefined;
};

export type EmojiSettingsViewProps = {
  /** 「絵文字セットを探す」の中身。読み取り層を触るので外から渡す。 */
  search?: JSX.Element;
  /** 直接持っている絵文字（kind:10030 の `emoji` タグ）。 */
  emojis: readonly CustomEmoji[];
  sets: readonly EmojiSetRow[];
  saving: boolean;
  /** いいねボタンで送るリアクション（アカウントの設定）。 */
  defaultReaction: ReactionInput;
};

/**
 * 自分の絵文字の設定。ピッカーに出るものをここで決める。セットは「外す」だけ
 * で、セットそのものは消さない —— 作った人のものだから。
 */
const EmojiSettingsView: Component<EmojiSettingsViewProps> = (props) => (
  <div class="flex flex-col gap-7">
    <SettingsSection
      id="reactionEmoji"
      scope="account"
      description={t("settings.emojiList.reactionDescription")}
    >
      <DefaultReactionField value={props.defaultReaction} />
    </SettingsSection>

    <SettingsSection
      id="emojiList"
      scope="account"
      description={t("settings.emojiList.description")}
    >
      <Show
        when={props.sets.length > 0 || props.emojis.length > 0}
        fallback={
          <p class="c-secondary rounded-2 border border-primary p-3 text-caption">
            {t("settings.emojiList.empty")}
          </p>
        }
      >
        <ul class="flex flex-col gap-px overflow-hidden rounded-2 border border-primary bg-tertiary">
          <For each={props.sets}>
            {(row) => <SetRow row={row} disabled={props.saving} />}
          </For>
          <Show when={props.emojis.length > 0}>
            <li class="flex flex-col gap-2 bg-primary px-3 py-2.5">
              <span class="c-secondary font-600 text-caption">
                {t("settings.emojiList.individual")}
              </span>
              <ul class="flex flex-col gap-1.5">
                <For each={props.emojis}>
                  {(emoji) => (
                    <EmojiRow emoji={emoji} disabled={props.saving} />
                  )}
                </For>
              </ul>
            </li>
          </Show>
        </ul>
      </Show>
      <AddEmojiSection emojis={props.emojis} disabled={props.saving} />
    </SettingsSection>

    <Show when={props.search}>
      {(search) => (
        <SettingsSection
          id="emojiFind"
          description={t("settings.emojiList.findDescription")}
        >
          {search() as never}
        </SettingsSection>
      )}
    </Show>

    <SettingsSection
      id="emojiManage"
      description={t("settings.emojiList.manageDescription")}
    >
      <div class="flex">
        <ButtonLink
          variant="secondary"
          size="sm"
          icon="i-material-symbols:open-in-new-rounded"
          href="https://koteitan.github.io/emoemo/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("settings.emojiList.openEmoemo")}
        </ButtonLink>
      </div>
    </SettingsSection>
  </div>
);

const SetRow: Component<{ row: EmojiSetRow; disabled: boolean }> = (props) => {
  const dispatch = useDispatch();
  const name = () => props.row.set?.title ?? props.row.ref.identifier;
  const emojis = () => props.row.set?.emojis ?? [];
  return (
    <li class="bg-primary px-3 py-2.5">
      <Collapsible.Root>
        <div class="flex items-start gap-2">
          <Collapsible.Trigger
            class="group flex shrink-0 cursor-pointer bg-transparent p-0"
            aria-label={t("settings.emojiList.openSet", { name: name() })}
          >
            <span
              class="i-material-symbols:arrow-drop-down-rounded c-secondary group-data-[state=closed]:-rotate-90 mt-0.5 size-5 shrink-0 transition-transform"
              aria-hidden="true"
            />
          </Collapsible.Trigger>
          <span class="min-w-0 flex-1">
            <EmojiSetHeading
              title={name()}
              pubkey={props.row.ref.pubkey}
              count={props.row.set?.emojis.length}
            />
          </span>
          <IconButton
            icon="i-material-symbols:do-not-disturb-on-outline-rounded"
            label={t("settings.emojiList.removeSet", { name: name() })}
            title={t("settings.emojiList.remove")}
            disabled={props.disabled}
            onClick={() =>
              dispatch({ type: "emoji-set/remove", ref: props.row.ref })
            }
          />
        </div>
        <Show
          when={props.row.set}
          fallback={
            <span class="c-secondary text-caption">
              {t("settings.relays.loading")}
            </span>
          }
        >
          {/* 閉じている間は、中身の見本だけを 1 行で出す。 */}
          <Collapsible.Context>
            {(api) => (
              <Show when={!api().open}>
                <div class="pt-2 pl-7">
                  <EmojiGrid emojis={emojis()} />
                </div>
              </Show>
            )}
          </Collapsible.Context>
        </Show>
        <Collapsible.Content class="motion-collapse">
          <div class="flex flex-col gap-2 pt-2">
            <Show when={emojis().length > 0}>
              <ul class="flex flex-col gap-1.5">
                <For each={emojis()}>
                  {(emoji) => (
                    <li class="flex items-center gap-2">
                      <EmojiPreview emoji={emoji} named />
                      <span class="c-primary min-w-0 flex-1 break-all text-body">
                        {`:${emoji.shortcode}:`}
                      </span>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <SetAddress target={props.row.ref} />
          </div>
        </Collapsible.Content>
      </Collapsible.Root>
    </li>
  );
};

/**
 * セットの住所。外したあとに入れ直したり、人に渡したりするために出す
 * （他クライアントは naddr で受け取る）。
 */
// `ref` という名前では渡せない（Solid が要素の参照として横取りする）。
const SetAddress: Component<{ target: EmojiSetRef }> = (props) => {
  const naddr = () =>
    encodeNaddr({
      identifier: props.target.identifier,
      pubkey: props.target.pubkey,
      eventKind: EMOJI_SET_KIND,
    });
  const [copied, setCopied] = createSignal<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const appWindow = useAppWindow();
  const copy = async (text: string) => {
    try {
      await appWindow.navigator.clipboard.writeText(text);
      setCopied(t("settings.emojiList.copied"));
    } catch {
      // 安全でない接続や、権限を断られたとき。黙っていると壊れて見える。
      setCopied(t("settings.emojiList.copyFailed"));
    }
    clearTimeout(timer);
    timer = setTimeout(() => setCopied(undefined), 2500);
  };

  return (
    <Show when={naddr()}>
      {(naddr) => (
        <div class="flex flex-wrap items-center gap-2 rounded-2 border border-primary p-2.5">
          <code class="c-secondary min-w-0 flex-1 break-all text-caption">
            {naddr()}
          </code>
          <Button
            variant="secondary"
            size="sm"
            icon="i-material-symbols:content-copy-outline-rounded"
            onClick={() => void copy(naddr())}
          >
            {copied() ?? t("settings.emojiList.copy")}
          </Button>
        </div>
      )}
    </Show>
  );
};

const EmojiRow: Component<{ emoji: CustomEmoji; disabled: boolean }> = (
  props,
) => {
  const dispatch = useDispatch();
  return (
    <li class="flex items-center gap-2">
      <EmojiPreview emoji={props.emoji} named />
      <span class="c-primary min-w-0 flex-1 break-all text-body">
        {`:${props.emoji.shortcode}:`}
      </span>
      <IconButton
        icon="i-material-symbols:do-not-disturb-on-outline-rounded"
        label={t("settings.emojiList.removeEmoji", {
          shortcode: props.emoji.shortcode,
        })}
        title={t("settings.emojiList.remove")}
        disabled={props.disabled}
        onClick={() =>
          dispatch({ type: "emoji/remove", shortcode: props.emoji.shortcode })
        }
      />
    </li>
  );
};

/**
 * 絵文字を 1 つ足す。画像を用意して足すか、文字から作って足すかを選ぶ。
 */
const AddEmojiSection: Component<{
  emojis: readonly CustomEmoji[];
  disabled: boolean;
}> = (props) => {
  const [source, setSource] = createSignal<"image" | "text">("image");
  return (
    <div class="flex flex-col gap-1.5">
      <span class="c-secondary font-600 text-caption">
        {t("settings.emojiList.addOne")}
      </span>
      <SegmentedControl
        label={t("settings.emojiList.howToMake")}
        variant="secondary"
        value={source()}
        onChange={setSource}
        options={[
          {
            value: "image",
            label: t("settings.emojiList.fromImage"),
            icon: "i-material-symbols:image-outline-rounded",
          },
          {
            value: "text",
            label: t("settings.emojiList.fromText"),
            icon: "i-material-symbols:text-fields-rounded",
          },
        ]}
      />
      <Show
        when={source() === "text"}
        fallback={<AddEmoji emojis={props.emojis} disabled={props.disabled} />}
      >
        <MakeEmoji emojis={props.emojis} disabled={props.disabled} />
      </Show>
    </div>
  );
};

/** 文字から作って足す。作る画面は、リアクションのピッカーと同じダイアログを登録専用で開く。 */
const MakeEmoji: Component<{
  emojis: readonly CustomEmoji[];
  disabled: boolean;
}> = (props) => {
  const dispatch = useDispatch();
  const [open, setOpen] = createSignal(false);
  const mounted = onceTrue(open);
  const neon = PRESETS.find((preset) => preset.id === "neon") ?? PRESETS[0];
  return (
    <div class="flex flex-col gap-1.5">
      <div>
        <Button
          variant="secondary"
          icon="i-material-symbols:add-rounded"
          disabled={props.disabled}
          onClick={() => setOpen(true)}
        >
          {t("settings.emojiList.make")}
        </Button>
      </div>
      <p class="c-secondary text-caption">{t("settings.emojiList.makeHint")}</p>
      <Show when={mounted() && neon}>
        {(preset) => (
          <MakerDialog
            open={open()}
            initialText=""
            initialStyle={styleOfPreset(preset())}
            presetId={preset().id}
            existingShortcodes={props.emojis.map((emoji) => emoji.shortcode)}
            onRegister={(spec, shortcode) => {
              dispatch({ type: "emoji/add-made", spec, shortcode });
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />
        )}
      </Show>
    </div>
  );
};

const AddEmoji: Component<{
  emojis: readonly CustomEmoji[];
  disabled: boolean;
}> = (props) => {
  const dispatch = useDispatch();
  const uploader = useUploader();
  const [shortcode, setShortcode] = createSignal("");
  const [url, setUrl] = createSignal("");
  const [error, setError] = createSignal<string>();
  const [uploading, setUploading] = createSignal(false);
  let picker: HTMLInputElement | undefined;

  const name = () => shortcode().trim().replace(/^:|:$/g, "");

  const submit = () => {
    const src = url().trim();
    if (name() === "" || src === "") {
      setError(t("settings.emojiList.errors.missing"));
      return;
    }
    if (!isEmojiShortcode(name())) {
      setError(t("settings.emojiList.errors.invalidName"));
      return;
    }
    if (!/^https?:\/\//i.test(src)) {
      setError(t("settings.emojiList.errors.invalidUrl"));
      return;
    }
    dispatch({ type: "emoji/add", shortcode: name(), url: src });
    setShortcode("");
    setUrl("");
    setError(undefined);
  };

  const uploadImage = async (file: File) => {
    if (!uploader) return;
    setUploading(true);
    setError(undefined);
    try {
      const blob = await uploader.upload(file);
      setUrl(blob.url);
      // 名前をまだ決めていなければ、ファイル名から埋める。
      if (name() === "") setShortcode(emojiShortcodeFromFileName(file.name));
    } catch (cause) {
      setError(
        cause instanceof NoUploadServerError
          ? t("settings.emojiList.errors.noUploadServer")
          : t("settings.emojiList.errors.uploadFailed"),
      );
    } finally {
      setUploading(false);
    }
  };

  const replacing = () =>
    props.emojis.some((emoji) => emoji.shortcode === name());

  return (
    <form
      class="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div class="flex flex-wrap items-center gap-2">
        <input
          class={`${textInputClass} w-32`}
          placeholder={t("settings.emojiList.nameShort")}
          aria-label={t("settings.emojiList.nameLabel")}
          value={shortcode()}
          disabled={props.disabled}
          onInput={(event) => {
            setShortcode(event.currentTarget.value);
            setError(undefined);
          }}
        />
        <input
          class={`${textInputClass} min-w-48 flex-1`}
          placeholder="https://example/neko.png"
          aria-label={t("settings.emojiList.urlLabel")}
          aria-invalid={error() !== undefined}
          aria-describedby={error() ? "emoji-add-error" : undefined}
          value={url()}
          disabled={props.disabled || uploading()}
          onInput={(event) => {
            setUrl(event.currentTarget.value);
            setError(undefined);
          }}
        />
        <Show when={uploader}>
          {/* 画像を選んで上げる。URL を手で用意しなくても足せるように。 */}
          <input
            ref={picker}
            type="file"
            accept="image/*"
            class="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void uploadImage(file);
            }}
          />
          <Button
            variant="secondary"
            icon="i-material-symbols:upload-rounded"
            disabled={props.disabled || uploading()}
            onClick={() => picker?.click()}
          >
            {uploading()
              ? t("settings.emojiList.uploading")
              : t("settings.emojiList.chooseImage")}
          </Button>
        </Show>
        <Button
          type="submit"
          variant="primary"
          icon="i-material-symbols:add-rounded"
          disabled={props.disabled || uploading()}
        >
          {t("settings.emojiList.add")}
        </Button>
      </div>
      <Show
        when={error()}
        fallback={
          <p class="c-secondary text-caption">
            {replacing()
              ? t("settings.emojiList.replaceHint")
              : t("settings.emojiList.nameHint")}
          </p>
        }
      >
        {(message) => (
          <p id="emoji-add-error" class="c-danger text-caption">
            {message()}
          </p>
        )}
      </Show>
    </form>
  );
};

export default EmojiSettingsView;
