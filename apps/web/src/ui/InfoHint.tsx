import { Tooltip } from "@ark-ui/solid/tooltip";
import { type Component, createSignal } from "solid-js";
import { Portal } from "./Portal";

/**
 * 名前や数の横に置く、補足のアイコン。触れるか押すと説明が出る。
 * 説明を毎回の文で出すと、並べたときに行が長くなる。
 */
const InfoHint: Component<{
  /** UnoCSS のアイコンのクラス。 */
  icon: string;
  /** 読み上げる名前。 */
  label: string;
  text: string;
}> = (props) => {
  // 触れて開くだけだと、指で使う端末では読めない。押しても開け閉めできるようにする。
  const [open, setOpen] = createSignal(false);

  return (
    <Tooltip.Root
      open={open()}
      onOpenChange={(details) => setOpen(details.open)}
      openDelay={200}
      closeOnClick={false}
      lazyMount
      unmountOnExit
    >
      <Tooltip.Trigger
        aria-label={props.label}
        class="c-secondary hover:c-primary grid size-5 shrink-0 cursor-help place-items-center rounded-1 bg-transparent p-0"
        onClick={(event) => {
          // スイッチの名前や投稿の中に置くと、押したときにそちらまで切り替わる・開く。
          event.preventDefault();
          event.stopPropagation();
          setOpen((current) => !current);
        }}
      >
        <span class={`${props.icon} size-4`} aria-hidden="true" />
      </Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content class="motion-pop c-primary max-w-64 rounded-2 border border-control bg-primary px-3 py-2 text-caption shadow-lg">
            {props.text}
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
};

export default InfoHint;
