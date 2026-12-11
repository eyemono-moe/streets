import {
  USER_CARD_HOVER_STORAGE_KEY,
  loadUserCardHover,
  saveUserCardHover,
} from "@streets/core/settings/user-card-hover-setting";
import { createSignal } from "solid-js";

const read = (): boolean => {
  try {
    return loadUserCardHover(localStorage.getItem(USER_CARD_HOVER_STORAGE_KEY));
  } catch {
    // ストレージが使えない環境でも、既定のまま使う。
    return loadUserCardHover(null);
  }
};

const [userCardHover, setValue] = createSignal(read());

/** 名前やアイコンに触れたときに名刺を出すか（この端末の設定）。 */
export { userCardHover };

export const setUserCardHover = (on: boolean) => {
  setValue(on);
  try {
    localStorage.setItem(USER_CARD_HOVER_STORAGE_KEY, saveUserCardHover(on));
  } catch {
    // 保存できなくても、いまの画面には当たっている。
  }
};
