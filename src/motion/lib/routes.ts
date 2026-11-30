/** /motion lives under this prefix; every asset URL and link goes through it. */
export const BASE = "/motion";

/** URL of a file in public/motion (e.g. "videos/3.ab12cd34ef.mp4"). */
export const asset = (path: string) => `${BASE}/${path.replace(/^\/+/, "")}`;
