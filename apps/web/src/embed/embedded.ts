import { createContext, useContext } from "solid-js";

/**
 * ほかのサイトに埋め込んだ投稿の中か。投稿の部品はアプリと同じものを使い、
 * メニュー・リアクション・名刺のように、読むだけの小さな枠に合わないものだけを省く。
 */
const EmbeddedContext = createContext(false);

export const EmbeddedProvider = EmbeddedContext.Provider;

export const useEmbedded = (): boolean => useContext(EmbeddedContext);
