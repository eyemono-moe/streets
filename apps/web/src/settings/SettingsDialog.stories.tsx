import type { DeckAppearance } from "@streets/core/deck/deck";
import type { NostrEvent } from "@streets/core/nostr/event";
import type { ReactionInput } from "@streets/core/nostr/reaction";
import type { RelayUrl } from "@streets/core/relay/relay-connection";
import { decodeBlockedRelayList } from "@streets/core/settings/blocked-relay-list";
import type { ColorScheme } from "@streets/core/settings/color-scheme";
import type { DeckLayout } from "@streets/core/settings/deck-layout-setting";
import { DEFAULT_KEYMAP } from "@streets/core/settings/keymap";
import type { SwipeMode } from "@streets/core/settings/swipe-mode-setting";
import type { UiContrast } from "@streets/core/settings/ui-contrast";
import { createResource, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { setChatOrder } from "../chat-order-setting";
import { StaticCustomEmojis } from "../emoji/custom-emojis";
import { EventSceneProvider } from "../storybook/EventScene";
import { useStoryNip05 } from "../storybook/nip05";
import {
  DEFAULT_APPEARANCE,
  PALETTES,
  applyColors,
  applyBackgroundBrightness,
  setUiContrast,
} from "../theme";
import { Mediates } from "../ui-events";
import { setUserCardHover } from "../user-card-hover-setting";
import { BlockedRelayMediator } from "./BlockedRelayMediator";
import { MediaMediator } from "./MediaMediator";
import { MuteMediator } from "./MuteMediator";
import { ProfileMediator } from "./ProfileMediator";
import { RelayMediator } from "./RelayMediator";
import SettingsDialog from "./SettingsDialog";

type Props = {
  wide: boolean;
  appearance: DeckAppearance;
  /** 省略すると、ダイアログが決める既定のページ（アカウント）で開く。 */
  page?: string;
  /** false で、ログインしていない人の設定（アカウントのページが無い）にする。 */
  signedIn?: boolean;
  query?: string;
  requestedSetting?: string;
};

const relayList = (tags: string[][]): NostrEvent => ({
  id: "0".repeat(64),
  pubkey: "1".repeat(64),
  created_at: 1_720_000_000,
  kind: 10002,
  tags,
  content: "",
  sig: "2".repeat(128),
});

/**
 * アプリではデッキの段が受け取るイベントを、ここで受けて手元の値に当てる。
 * 色はストーリーの画面全体に当たる（ツールバーのテーマ色より優先される）。
 */
const STORY_VIEWER = "1".repeat(64);

/** 暗号化はせず、そのまま通す署名器。ストーリーでは非公開のミュートも読み書きできる。 */
const storySigner = {
  getPublicKey: async () => STORY_VIEWER,
  signEvent: async () => {
    throw new Error("ストーリーでは署名しません");
  },
  nip44: {
    encrypt: async (_peer: string, plaintext: string) => plaintext,
    decrypt: async (_peer: string, ciphertext: string) => ciphertext,
  },
};

const muteListEvent = (tags: string[][], content: string): NostrEvent => ({
  ...relayList(tags),
  kind: 10000,
  content,
});

const blockedRelayList = (tags: string[][], content = ""): NostrEvent => ({
  ...relayList(tags),
  kind: 10006,
  content,
});

const Story = (props: Props) => {
  const [scheme, setScheme] = createSignal<ColorScheme>("system");
  const [contrast, setContrast] = createSignal<UiContrast>(1);
  const [backgroundBrightness, setBackgroundBrightness] = createSignal({
    light: 0,
    dark: 0,
  });
  const [appearance, setAppearance] = createSignal(props.appearance);
  const [writeProgress, setWriteProgress] = createSignal(true);
  const [errorReport, setErrorReport] = createSignal(true);
  const [clientTag, setClientTag] = createSignal(false);
  const [notifyQuoted, setNotifyQuoted] = createSignal(true);
  const [keymap, setKeymap] = createSignal(DEFAULT_KEYMAP);
  const [columnDigits, setColumnDigits] = createSignal(true);
  const [deckLayout, setDeckLayout] = createSignal<DeckLayout>("auto");
  const [swipeMode, setSwipeMode] = createSignal<SwipeMode>("loop");
  const [columnStretch, setColumnStretch] = createSignal(false);
  const [defaultReaction, setDefaultReaction] = createSignal<ReactionInput>({
    type: "like",
  });
  const [blocked, setBlocked] = createSignal<NostrEvent | undefined>(
    blockedRelayList(
      [["relay", "wss://spam.example/"]],
      JSON.stringify([["relay", "wss://hidden.example/"]]),
    ),
  );
  const [blockedDecoded] = createResource(
    () => ({ event: blocked() }),
    ({ event }) => decodeBlockedRelayList(event, storySigner, STORY_VIEWER),
  );
  // リレーの一覧は、保存したらそのまま手元の版を差し替える（署名もリレーも無い）。
  const [relays, setRelays] = createSignal<NostrEvent | undefined>(
    relayList([
      ["r", "wss://relay.damus.io/"],
      ["r", "wss://nos.lol/"],
      ["r", "wss://yabu.me/", "read"],
    ]),
  );
  const [mutes, setMutes] = createSignal<NostrEvent | undefined>(
    muteListEvent(
      [["t", "spoiler"]],
      JSON.stringify([
        ["word", "ネタバレ"],
        ["e", "a".repeat(64)],
      ]),
    ),
  );
  const [profile, setProfile] = createSignal<NostrEvent | undefined>({
    ...relayList([]),
    kind: 0,
    content: JSON.stringify({
      display_name: "わたし",
      name: "me",
      about: "Nostr のクライアントを作っています。",
      nip05: "me@example.com",
      website: "https://example.com",
    }),
  });
  applyColors(props.appearance);
  useStoryNip05({
    "me@example.com": { kind: "found", pubkey: STORY_VIEWER },
  });
  return (
    // 「絵文字セットを探す」が読み取り層を引く。リレーには繋がず、何も見つからない。
    // 自分の絵文字は固定の一覧で渡す（アプリでは CustomEmojisMediator が持つ）。
    <EventSceneProvider scene={{ events: [] }}>
      <StaticCustomEmojis
        emojis={[
          { shortcode: "neko", url: "https://example.invalid/neko.png" },
        ]}
      >
        <ProfileMediator
          writer={{
            replace: async (_kind, _identifier, mutation) => {
              const draft = await mutation(profile());
              const next = {
                ...relayList([]),
                kind: 0,
                content: draft.content,
              };
              setProfile(next);
              return { event: next } as never;
            },
          }}
          pubkey={STORY_VIEWER}
          profile={profile}
        >
          <MuteMediator
            writer={{
              replace: async (_kind, _identifier, mutation) => {
                const draft = await mutation(mutes());
                const next = muteListEvent(draft.tags, draft.content);
                setMutes(next);
                return { event: next } as never;
              },
            }}
            signer={storySigner}
            viewer={STORY_VIEWER}
            muteList={mutes}
            settled={() => true}
          >
            <RelayMediator
              writer={{
                replace: async (_kind, _identifier, mutation) => {
                  const draft = await mutation(relays());
                  const next = relayList(draft.tags);
                  setRelays(next);
                  return { event: next } as never;
                },
              }}
              relayList={relays}
              settled={() => true}
              statusOf={(url: RelayUrl) =>
                url === "wss://yabu.me/" ? "failing" : "in-use"
              }
              infoOf={(url: RelayUrl) =>
                url === "wss://yabu.me/"
                  ? { name: "yabu.me", description: "日本のリレーです。" }
                  : undefined
              }
            >
              <BlockedRelayMediator
                writer={{
                  replace: async (_kind, _identifier, mutation) => {
                    const draft = await mutation(blocked());
                    const next = blockedRelayList(draft.tags, draft.content);
                    setBlocked(next);
                    return { event: next } as never;
                  },
                }}
                signer={storySigner}
                viewer={STORY_VIEWER}
                list={() => blockedDecoded.latest}
              >
                <MediaMediator
                  writer={{
                    replace: async () => ({ event: relayList([]) }) as never,
                  }}
                  blossomList={() => undefined}
                  nip96List={() => undefined}
                >
                  <Mediates
                    handle={(event) => {
                      switch (event.type) {
                        case "deck/set-color-scheme":
                          setScheme(event.scheme);
                          return false;
                        case "deck/preview-ui-contrast":
                        case "deck/set-ui-contrast":
                          setContrast(event.contrast);
                          setUiContrast(event.contrast, false);
                          return true;
                        case "deck/preview-background-brightness":
                        case "deck/set-background-brightness":
                          setBackgroundBrightness((current) => ({
                            ...current,
                            [event.scheme]: event.value,
                          }));
                          applyBackgroundBrightness(
                            event.scheme,
                            event.value,
                            false,
                          );
                          return true;
                        case "deck/preview-appearance":
                          applyColors(event.appearance);
                          return true;
                        case "deck/set-write-progress":
                          setWriteProgress(event.on);
                          return true;
                        case "deck/set-error-report":
                          setErrorReport(event.on);
                          return true;
                        case "deck/set-client-tag":
                          setClientTag(event.on);
                          return true;
                        case "deck/set-notify-quoted":
                          setNotifyQuoted(event.on);
                          return true;
                        case "deck/set-column-digits":
                          setColumnDigits(event.on);
                          return true;
                        case "deck/set-column-stretch":
                          setColumnStretch(event.on);
                          return true;
                        case "deck/set-user-card-hover":
                          setUserCardHover(event.on);
                          return true;
                        case "deck/set-deck-layout":
                          setDeckLayout(event.layout);
                          return true;
                        case "deck/set-swipe-mode":
                          setSwipeMode(event.mode);
                          return true;
                        case "deck/set-chat-order":
                          setChatOrder(event.order);
                          return true;
                        case "deck/set-default-reaction":
                          setDefaultReaction(event.input);
                          return true;
                        case "deck/set-shortcut":
                          setKeymap((current) => ({
                            ...current,
                            [event.action]: event.hotkey,
                          }));
                          return true;
                        case "deck/set-appearance":
                          applyColors(event.appearance);
                          setAppearance(event.appearance);
                          return true;
                        default:
                          return false;
                      }
                    }}
                  >
                    <SettingsDialog
                      open
                      signedIn={props.signedIn !== false}
                      wide={props.wide}
                      scheme={scheme()}
                      contrast={contrast()}
                      backgroundBrightness={backgroundBrightness()}
                      appearance={appearance()}
                      writeProgress={writeProgress()}
                      errorReport={errorReport()}
                      clientTag={clientTag()}
                      notifyQuoted={notifyQuoted()}
                      keymap={keymap()}
                      columnDigits={columnDigits()}
                      deckLayout={deckLayout()}
                      swipeMode={swipeMode()}
                      columnStretch={columnStretch()}
                      defaultReaction={defaultReaction()}
                      initialPage={props.page}
                      initialQuery={props.query}
                      requestedSetting={props.requestedSetting}
                    />
                  </Mediates>
                </MediaMediator>
              </BlockedRelayMediator>
            </RelayMediator>
          </MuteMediator>
        </ProfileMediator>
      </StaticCustomEmojis>
    </EventSceneProvider>
  );
};

const meta = {
  title: "設定/設定のダイアログ",
  component: Story,
  args: { wide: true, appearance: DEFAULT_APPEARANCE },
  argTypes: { appearance: { control: false } },
  parameters: { viewport: { defaultViewport: "responsive" } },
} satisfies Meta<Props>;

export default meta;
type S = StoryObj<typeof meta>;

/** 開いた直後。一覧の先頭（アカウント）から始まる。 */
export const 開いた直後: S = {};

export const 表示_広い画面: S = { args: { page: "display" } };

export const 表示_狭い画面: S = { args: { page: "display", wide: false } };

export const 表示_自分で選んだ色: S = {
  args: {
    page: "display",
    appearance: { accent: "#E0457B", ui: "#1F3B4D" },
  },
};

export const 表示_シアン: S = {
  args: {
    page: "display",
    appearance: { accent: PALETTES.cyan.accent, ui: PALETTES.cyan.ui },
  },
};

export const プライバシー_広い画面: S = { args: { page: "privacy" } };

export const プライバシー_狭い画面: S = {
  args: { page: "privacy", wide: false },
};

export const 絵文字_広い画面: S = { args: { page: "emoji" } };

export const キーボード_広い画面: S = { args: { page: "keyboard" } };

export const キーボード_狭い画面: S = {
  args: { page: "keyboard", wide: false },
};

export const リレー_広い画面: S = { args: { page: "relays" } };

export const リレー_狭い画面: S = { args: { page: "relays", wide: false } };

export const ミュート_広い画面: S = { args: { page: "mute" } };

export const ミュート_狭い画面: S = { args: { page: "mute", wide: false } };

export const アカウント_広い画面: S = { args: { page: "account" } };

export const アカウント_狭い画面: S = {
  args: { page: "account", wide: false },
};

export const ログインしていない_広い画面: S = { args: { signedIn: false } };

export const ログインしていない_狭い画面: S = {
  args: { signedIn: false, wide: false },
};

export const 設定検索_広い画面: S = {
  args: { query: "カラム" },
};

export const 設定検索_狭い画面: S = {
  args: { query: "画像", wide: false },
};

export const 設定検索_詳しくの項目: S = {
  args: { query: "ローディング" },
};

export const 設定検索_プロフィール画像: S = {
  args: { query: "プロフィール画像" },
};

export const パレットからカラム幅を開く: S = {
  args: { requestedSetting: "display.column-width" },
};

export const 設定検索_長い項目名_狭い画面: S = {
  args: { query: "Zap", wide: false },
};

export const 設定検索_該当なし: S = {
  args: { query: "存在しない設定" },
};

export const 設定検索_ログインしていない: S = {
  args: { query: "リレー", signedIn: false },
};
