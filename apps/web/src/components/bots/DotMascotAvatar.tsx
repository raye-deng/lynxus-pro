import { dotAvatarMotion, dotAvatarStill } from "@lynxus-pro/shared/dotAvatarArtwork";
import { useState, type ReactNode } from "react";

export function DotMascotAvatar({
  fallback,
  motion = false,
  size = 28,
}: {
  readonly fallback: ReactNode;
  readonly motion?: boolean;
  readonly size?: 28 | 36;
}) {
  const [failed, setFailed] = useState<"motion" | "still">();
  if (failed === "still") return fallback;
  return (
    <picture
      data-dot-mascot=""
      className="block shrink-0 overflow-hidden rounded-lg"
      style={{ width: size, height: size }}
    >
      {motion && failed !== "motion" ? (
        <source srcSet={dotAvatarMotion} media="(prefers-reduced-motion: no-preference)" />
      ) : null}
      <img
        alt=""
        src={dotAvatarStill}
        width={size}
        height={size}
        className="block size-full object-contain"
        onError={(event) =>
          setFailed(event.currentTarget.currentSrc === dotAvatarMotion ? "motion" : "still")
        }
      />
    </picture>
  );
}
