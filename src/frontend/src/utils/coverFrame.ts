import type { CSSProperties } from "react";
import type { MediaFrame } from "../api/media";

export const MIN_ZOOM = 100;
export const MAX_ZOOM = 300;
export const CENTERED_FRAME: MediaFrame = { x: 50, y: 50, zoom: MIN_ZOOM };

interface Size {
  width: number;
  height: number;
}

/** The style of an `object-cover` image filling a banner that clips it.
 * Scaling around the same point `object-position` pins keeps the frame
 * exact in a banner of any shape. */
export function coverFrameStyle(frame: MediaFrame | null): CSSProperties | undefined {
  if (!frame) return undefined;
  const point = `${frame.x}% ${frame.y}%`;
  return { objectPosition: point, transform: `scale(${frame.zoom / 100})`, transformOrigin: point };
}

/** How many pixels of the image the banner cuts off in each direction. */
export function hiddenPixels(image: Size, banner: Size, zoom: number): Size {
  if (image.width <= 0 || image.height <= 0) return { width: 0, height: 0 };
  const scale = Math.max(banner.width / image.width, banner.height / image.height) * (zoom / 100);
  return { width: image.width * scale - banner.width, height: image.height * scale - banner.height };
}

/** The frame after the image is dragged by `dx`/`dy` pixels from `start`:
 * it follows the pointer and stops at its edges. A direction in which
 * nothing is cut off does not move. */
export function dragFrame(start: MediaFrame, dx: number, dy: number, hidden: Size): MediaFrame {
  return { ...start, x: moved(start.x, dx, hidden.width), y: moved(start.y, dy, hidden.height) };
}

function moved(percent: number, delta: number, hidden: number): number {
  if (hidden < 1) return percent;
  return Math.round(Math.min(100, Math.max(0, percent - (delta / hidden) * 100)));
}
