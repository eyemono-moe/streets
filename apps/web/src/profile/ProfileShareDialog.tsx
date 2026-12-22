import { QrCode } from "@ark-ui/solid/qr-code";
import {
  PROFILE_LINK_FORMATS,
  type ProfileLinkFormat,
  profileLinks,
} from "@streets/core/nostr/profile-links";
import { type Component, type JSX, Show, createSignal } from "solid-js";
import { useAppWindow } from "../app-window";
import { t } from "../i18n/locale";
import { ProfileName } from "../note/Name";
import { useProfileDetails } from "../note/use-profile";
import { useReadLayer } from "../read-layer";
import { notifyError, notifySuccess } from "../toast";
import Button from "../ui/Button";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "../ui/Dialog";
import SegmentedControl from "../ui/SegmentedControl";

const formatLabel = (format: ProfileLinkFormat) => {
  switch (format) {
    case "streets":
      return "Streets";
    case "njump":
      return "njump";
    case "npub":
      return "npub";
    case "nprofile":
      return "nprofile";
  }
};

const formatHint = (format: ProfileLinkFormat) => {
  switch (format) {
    case "streets":
      return t("profile.share.hint.streets");
    case "njump":
      return t("profile.share.hint.njump");
    case "npub":
      return t("profile.share.hint.npub");
    case "nprofile":
      return t("profile.share.hint.nprofile");
  }
};

export const ProfileShareDialogView: Component<{
  links: Record<ProfileLinkFormat, string>;
  title?: JSX.Element;
  /** 開いたときに選んでおく形式。 */
  initialFormat?: ProfileLinkFormat;
  onClose: () => void;
}> = (props) => {
  const appWindow = useAppWindow();
  const [format, setFormat] = createSignal<ProfileLinkFormat>(
    props.initialFormat ?? "streets",
  );
  const value = () => props.links[format()];
  const copy = async () => {
    try {
      await appWindow.navigator.clipboard.writeText(value());
      notifySuccess(t("profile.share.copied"));
    } catch (cause) {
      // 非セキュアな接続や権限拒否で失敗する。黙って何も起きないと壊れて見える。
      notifyError(cause, t("profile.share.copyFailed"));
    }
  };

  return (
    <DialogRoot open onClose={props.onClose}>
      <DialogPortal>
        <DialogContent class="w-full max-w-100 rounded-3 border border-primary">
          <div class="flex min-h-12 shrink-0 items-start gap-2 py-3 pr-3 pl-4">
            <DialogTitle class="break-anywhere min-w-0 flex-1 font-600 text-body">
              {props.title ?? t("profile.share.title.default")}
            </DialogTitle>
            <DialogClose />
          </div>
          <DialogBody class="flex flex-col items-center gap-3 px-4 pb-4">
            <SegmentedControl
              label={t("profile.share.format")}
              options={PROFILE_LINK_FORMATS.map((option) => ({
                value: option,
                label: formatLabel(option),
              }))}
              value={format()}
              onChange={setFormat}
              block
            />
            <QrCode.Root
              value={value()}
              encoding={{ ecc: "L" }}
              class="rounded-2 bg-white p-3"
            >
              <QrCode.Frame class="size-48 fill-black">
                <QrCode.Pattern />
              </QrCode.Frame>
            </QrCode.Root>
            <p class="c-secondary text-center text-caption">
              {formatHint(format())}
            </p>
            <p class="w-full select-all break-all rounded-2 bg-secondary px-3 py-2 font-mono text-caption">
              {value()}
            </p>
            <Button
              icon="i-material-symbols:content-copy-outline-rounded"
              onClick={() => void copy()}
            >
              {t("profile.share.copy")}
            </Button>
          </DialogBody>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  );
};

/** その人を指すリンクを、形式を選んで QR で見せ、コピーさせる。 */
const ProfileShareDialog: Component<{ pubkey: string; onClose: () => void }> = (
  props,
) => {
  const { routing } = useReadLayer();
  const profile = useProfileDetails(() => props.pubkey);
  const links = () =>
    profileLinks({
      pubkey: props.pubkey,
      writeRelays: routing?.writeRelaysFor(props.pubkey) ?? [],
      // ピクチャーインピクチャーの窓は about:blank なので、元のタブの場所を使う。
      origin: location.origin,
    });
  return (
    <Show when={links()}>
      {(ready) => (
        <ProfileShareDialogView
          links={ready()}
          title={
            <>
              {t("profile.share.title.before")}
              <ProfileName
                pubkey={props.pubkey}
                profile={profile()?.profile}
                tags={profile()?.tags}
              />
              {t("profile.share.title.after")}
            </>
          }
          onClose={props.onClose}
        />
      )}
    </Show>
  );
};

export default ProfileShareDialog;
