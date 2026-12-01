"use client";

import { useCallback, useState } from "react";
import type { BackgroundFit, SceneAvatarResponse } from "../../api/scenes";
import { useMeetingAvatar } from "../../hooks/useMeetingAvatar";
import { boxToPercent, imageBox } from "./sceneLayout";

interface NaturalSize {
  src: string;
  width: number;
  height: number;
}

/**
 * A decorative image filling its 4:5 frame. Until it loads it is a centred
 * CSS cover, so the server render and the first client render match; once
 * its natural size is known, `imageBox` places it by `fit`. A plain `<img>`:
 * scene media are same-origin storage paths, not `SafeImage` URLs.
 */
export function FittedImage({ src, fit }: { src: string; fit: BackgroundFit | null }) {
  const [natural, setNatural] = useState<NaturalSize | null>(null);
  const measure = useCallback(
    (img: HTMLImageElement) => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setNatural((prev) =>
          prev?.src === src ? prev : { src, width: img.naturalWidth, height: img.naturalHeight },
        );
      }
    },
    [src],
  );
  // An image cached before hydration has loaded already and fires no onLoad.
  const measureIfComplete = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete) measure(img);
    },
    [measure],
  );

  const size = natural?.src === src ? natural : null;
  const box = size ? boxToPercent(imageBox(size.width, size.height, fit)) : null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- scene media are positioned by hand
    <img
      ref={measureIfComplete}
      src={src}
      alt=""
      draggable={false}
      onLoad={(e) => measure(e.currentTarget)}
      className={box ? "absolute max-w-none" : "absolute inset-0 h-full w-full object-cover object-center"}
      style={
        box ? { left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` } : undefined
      }
    />
  );
}

export interface SceneAvatarProps {
  /** The scene's avatar (`scene.avatar`, a tile's `scene_avatar`), or `null` without one. */
  avatar: SceneAvatarResponse | null;
  /** Shown in the brand fill when neither the scene nor the admin has an avatar. */
  fallbackInitial: string;
  /** Sizes the frame, e.g. `aspect-[4/5] w-full` or `absolute inset-0`. */
  className?: string;
  /** Font size of the fallback initial. */
  initialClassName?: string;
}

/** A meeting's 4:5 image: the scene avatar, else the admin's system meeting
 * avatar, else the brand colour with a white initial. */
export function SceneAvatar({
  avatar,
  fallbackInitial,
  className = "",
  initialClassName = "text-[42px]",
}: SceneAvatarProps) {
  const { data: systemAvatar } = useMeetingAvatar(avatar === null);
  return (
    <div className={`relative overflow-hidden ${className}`}>
      {avatar ? (
        <FittedImage src={avatar.thumb_url} fit={avatar.fit} />
      ) : systemAvatar ? (
        <FittedImage src={systemAvatar.thumb_url} fit={null} />
      ) : (
        <div
          className={`absolute inset-0 flex items-center justify-center bg-primary font-serif font-extrabold text-on-primary ${initialClassName}`}
        >
          <span aria-hidden="true">{fallbackInitial}</span>
        </div>
      )}
    </div>
  );
}
