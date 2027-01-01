export type AchernusBrowserEmbed =
  | {
      provider: "youtube";
      kind: "video" | "playlist";
      src: string;
      originalUrl: string;
      title: string;
    }
  | {
      provider: "x";
      kind: "post" | "profile";
      srcDoc: string;
      originalUrl: string;
      title: string;
    };

export function resolveAchernusBrowserEmbed(input: string): AchernusBrowserEmbed | null;
