import { profileLinks } from "@streets/core/nostr/profile-links";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { ProfileShareDialogView } from "./ProfileShareDialog";

const PUBKEY =
  "7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e";

const linksWith = (writeRelays: readonly string[]) => {
  const links = profileLinks({
    pubkey: PUBKEY,
    writeRelays,
    origin: "https://streets.example",
  });
  if (!links) throw new Error("公開鍵の形が崩れている");
  return links;
};

const meta = {
  title: "ユーザー/QR とリンク",
  component: ProfileShareDialogView,
  args: {
    links: linksWith(["wss://relay.example/", "wss://nos.example/"]),
    title: "ストリートさんの QR とリンク",
    onClose: () => {},
  },
  argTypes: { links: { control: false } },
} satisfies Meta<typeof ProfileShareDialogView>;

export default meta;
type S = StoryObj<typeof meta>;

export const Streets: S = {};
export const njump: S = { args: { initialFormat: "njump" } };
export const npub: S = { args: { initialFormat: "npub" } };
export const nprofile: S = { args: { initialFormat: "nprofile" } };
export const リレーが分からない人のnprofile: S = {
  args: { initialFormat: "nprofile", links: linksWith([]) },
};
export const 長いリレーのnprofile: S = {
  args: {
    initialFormat: "nprofile",
    links: linksWith([
      "wss://a-very-long-relay-hostname.example.com/with/a/long/path/segment",
      "wss://another-relay-with-a-long-name.example.org/nostr",
    ]),
  },
};
export const 長い名前: S = {
  args: {
    title:
      "とてもとても長い名前のユーザーでダイアログの見出しが折り返されるかどうかを見るさんの QR とリンク",
  },
};
export const 狭い画面: S = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
