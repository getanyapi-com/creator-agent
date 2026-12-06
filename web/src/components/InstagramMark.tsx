import { siInstagram } from "simple-icons";

/** Instagram's own mark, drawn in the current text colour. */
export function InstagramMark({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg role="img" aria-label="Instagram" viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor">
      <path d={siInstagram.path} />
    </svg>
  );
}
