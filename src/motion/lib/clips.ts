import raw from "./clips.json";
import { asset } from "./routes";

/**
 * One motion video. clips.json is written by `node scripts/motion-assets.mjs` from
 * "porto motion/<n>.mp4"; don't edit it by hand. Order = file number = gallery order.
 */
export type Clip = {
  id: string;
  /** Absolute URL of the 960px H.264 encode (hashed file name, served immutable). */
  video: string;
  /** Absolute URL of frame 0 of that encode, as WebP. */
  poster: string;
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  /** Average colour of the poster, the card's fill until the poster loads. */
  color: string;
};

export const clips: Clip[] = raw.map((clip) => ({
  ...clip,
  video: asset(clip.video),
  poster: asset(clip.poster),
}));
