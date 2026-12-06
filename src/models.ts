/**
 * The models a run uses, as chosen on 2026-11-21 (round 4, Part C); video watching moved to Gemini on
 * 2026-12-06. The agent model, then its fallback when no seller offers it at the discount floor.
 */
export const AGENT_MODELS = ["glm-5.3-flash", "deepseek-v4.1-flash"];
/**
 * Gemini 3.5 Flash Lite watches and hears the downscaled copy first, sent as an `image_url` part; Muse
 * Spark 1.2 Contributor watches the same copy, sent as a `video_url` part, only when Gemini fails
 * (2026-12-06). The agent, verifier and contact scan stay on GLM and DeepSeek.
 */
export const VIDEO_MODELS = { primary: "gemini-3-5-flash-lite", fallback: "muse-spark-1.2-contributor" };
/** Reads each content claim and each sentence of the answer beside its evidence (round 4, C1). */
export const VERIFIER_MODEL = "glm-5.3-flash";
/** Scans every free-text string of the display object for a way to contact a person (round 4, A2 and C1). */
export const CONTACT_SCAN_MODEL = "glm-5.3-flash";
