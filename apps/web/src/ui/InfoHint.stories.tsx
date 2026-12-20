import type { Meta, StoryObj } from "storybook-solidjs-vite";
import InfoHint from "./InfoHint";

type Args = { icon: string; label: string; text: string };

const meta = {
  title: "UI/InfoHint",
  component: (props: Args) => (
    <div class="flex items-center gap-1.5 p-10">
      <span class="c-accent-5 font-700">1,000 sats</span>
      <InfoHint {...props} />
    </div>
  ),
  args: {
    icon: "i-material-symbols:help-outline-rounded",
    label: "確かめていない",
    text: "この金額が本当に支払われたかは確かめていません。",
  },
} satisfies Meta<Args>;

export default meta;
type S = StoryObj<typeof meta>;

export const はてな: S = {};
export const 長い説明: S = {
  args: { text: "とても長い説明。".repeat(12) },
};
