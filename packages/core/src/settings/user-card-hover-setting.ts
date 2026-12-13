/**
 * 名前やアイコンに触れたときに名刺を出すか。端末ごとの設定 ——
 * マウスで読む端末では邪魔に感じても、別の端末では使いたい、があるから。
 */
export const USER_CARD_HOVER_STORAGE_KEY = "streets.v1.userCardHover";

/** 未保存・読めない値は出す（既定は今までどおり）。 */
export const loadUserCardHover = (raw: string | null): boolean => raw !== "off";

export const saveUserCardHover = (on: boolean): string => (on ? "on" : "off");
