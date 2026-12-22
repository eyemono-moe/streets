import type { Component } from "solid-js";
import { t } from "../i18n/locale";
import InfoHint from "./InfoHint";

/** その設定をどこに保存するか。 */
export type StorageScope = "device" | "account";

const ICON: Record<StorageScope, string> = {
  device: "i-material-symbols:devices-outline-rounded",
  account: "i-material-symbols:cloud-outline",
};

/** 設定の名前の横に置く、保存先のアイコン。 */
const StorageHint: Component<{ scope: StorageScope }> = (props) => (
  <InfoHint
    icon={ICON[props.scope]}
    label={t(`ui.storageHint.${props.scope}.label`)}
    text={t(`ui.storageHint.${props.scope}.text`)}
  />
);

export default StorageHint;
