import { MotionGallery } from "@/motion/components/motion-gallery";
import { clips } from "@/motion/lib/clips";

export default function MotionPage() {
  return (
    <main>
      <h1 className="sr-only">Motion work by Mal</h1>
      <MotionGallery clips={clips} />
    </main>
  );
}
