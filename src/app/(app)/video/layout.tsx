import { video } from "@/modules/video/gate";

/** Answers 404 while the Video module is switched off (PRD MOD6). */
export default function VideoLayout({ children }: { children: React.ReactNode }) {
  video.check();
  return children;
}
