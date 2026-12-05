/** Every mascot's face is drawn on this square, so one drawing serves the tab icon, the home screen icon and the header. */
export const MARK_VIEWBOX = "0 0 32 32";

/** Where the eyes look: x and y from -1 to 1, 0 0 straight ahead, a length of 1 as far as the pupils can go. */
export interface Gaze {
  x: number;
  y: number;
}
