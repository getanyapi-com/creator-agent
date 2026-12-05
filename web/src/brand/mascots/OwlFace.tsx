import { OwlEye } from "./OwlEye";
import type { OwlProps } from "./owlColors";

/** The owl's head on the mark's square: ear tufts, two big heavy-lidded eyes looking down at a reel, a beak. */
export function OwlFace({ colors }: OwlProps) {
  return (
    <>
      <path
        d="M1.6 4Q8 6.4 11 9Q16 11.4 21 9Q24 6.4 30.4 4Q31.2 10 30.6 16V20Q30.6 29.6 16 29.6Q1.4 29.6 1.4 20V16Q0.8 10 1.6 4Z"
        fill={colors.body}
        stroke={colors.line}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <OwlEye colors={colors} cx={9.6} cy={17.6} r={6.6} lookX={0.8} lookY={2.2} />
      <OwlEye colors={colors} cx={22.4} cy={17.6} r={6.6} lookX={-0.8} lookY={2.2} />
      <path d="M13.4 21.8Q16 20.6 18.6 21.8Q17.9 25.2 16 27.4Q14.1 25.2 13.4 21.8Z" fill={colors.beak} />
    </>
  );
}
