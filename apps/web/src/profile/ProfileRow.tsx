import { buildUserColumn } from "@streets/core/deck/column-presets";
import { parseContent } from "@streets/core/nostr/content";
import { type Component, type JSX, Show } from "solid-js";
import Avatar from "../note/Avatar";
import { ProfileName, ProfileText } from "../note/Name";
import NoteText from "../note/NoteText";
import { useProfileDetails } from "../note/use-profile";
import { useDispatch } from "../ui-events";
import FollowButton from "./FollowButton";

type ProfileProps = { pubkey: string; detail?: JSX.Element };

/** 1 人ぶんの中身。外枠を持たないので、リポストの枠の中にもそのまま置ける。 */
export const ProfileSummary: Component<ProfileProps> = (props) => {
  const details = useProfileDetails(() => props.pubkey);
  const profile = () => details()?.profile;
  return (
    <div class="flex items-start gap-3">
      <Avatar pubkey={props.pubkey} size="normal" />
      {/*
        名前・id・bio をできるだけ見せる（Penpot: Follow states の「改善案」）。
        名前と id は横幅いっぱいで切り、bio はボタンの下まで広げて 3 行で切る。
      */}
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <div class="flex items-start gap-3">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="c-primary truncate font-600 text-body">
              <ProfileName
                pubkey={props.pubkey}
                profile={profile()}
                tags={details()?.tags}
              />
            </span>
            <Show when={profile()?.displayName && profile()?.name}>
              {(name) => (
                <span class="c-secondary truncate text-caption">
                  @
                  <ProfileText text={name()} tags={details()?.tags} />
                </span>
              )}
            </Show>
          </div>
          <FollowButton pubkey={props.pubkey} size="small" />
        </div>
        {props.detail}
        <Show when={profile()?.about}>
          {(about) => (
            <NoteText
              tokens={parseContent(about(), details()?.tags ?? [])}
              class="c-secondary line-clamp-3 text-caption"
              emojiClass="h-[1em]"
            />
          )}
        </Show>
      </div>
    </div>
  );
};

/** 一覧の 1 人。押すとその人のカラムを重ねる。 */
const ProfileRow: Component<ProfileProps> = (props) => {
  const dispatch = useDispatch();
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- キーボードでカラムを開く経路はまだ無い（押せるのはポインタだけ）
    <div
      class="cursor-pointer bg-primary"
      onClick={(event) => {
        // ボタンの上で押したときは開かない。フォローだけしたい人を邪魔しない。
        if (
          event.target instanceof Element &&
          event.target.closest("button") !== null
        ) {
          return;
        }
        dispatch({ type: "stack/open", column: buildUserColumn(props.pubkey) });
      }}
    >
      {/*
        画面の外を飛ばすのは中身だけ。行そのものに当てると、下線が端数の位置で
        丸められて消えることがある。
      */}
      <div class="offscreen-skip px-3 py-2.5">
        <ProfileSummary {...props} />
      </div>
    </div>
  );
};

export default ProfileRow;
