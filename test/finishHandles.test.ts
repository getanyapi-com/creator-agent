import { describe, expect, it } from "vitest";
import { MemoryContactStore } from "../src/contactStore.ts";
import { MemoryEvidenceStore } from "../src/evidence.ts";
import { parseFinish } from "../src/finish/parse.ts";
import { validateFinish } from "../src/finish/validate.ts";
import { toCreatorRow, toVideoRow } from "../src/ingest.ts";
import { toInstagramCreatorRow, toInstagramReelRow } from "../src/ingestInstagram.ts";
import { kept, NOW_SEC, searchRow } from "./fakes.ts";

const REEL = "DXbea00001";

/** @ann on TikTok with video 100, @bea on Instagram with one reel. */
function store() {
  const evidence = new MemoryEvidenceStore();
  const contacts = new MemoryContactStore();
  const tt = toVideoRow(searchRow("100", "ann", 5_000, "honeydew app ugc"), "q", contacts);
  if (tt) evidence.putVideo(tt);
  evidence.putCreator(kept(toCreatorRow({ handle: "ann", followers: 900, bio: "" }, "ann", contacts, ["100"])));
  const ig = toInstagramReelRow({ shortcode: REEL, username: "bea", caption: "honeydew app ugc", views: 5_000, createdUtc: NOW_SEC - 86_400 }, "q", contacts);
  if (ig) evidence.putVideo(ig.row);
  evidence.putCreator(kept(toInstagramCreatorRow({ handle: "bea", followers: 900, bio: "" }, "bea", contacts, [`reel:${REEL}`])));
  return evidence;
}

describe("the finish's handles in the prompt's tt:@ / ig:@ notation (live run, 2026-12-06)", () => {
  it("drop the prefix in creators and close, and name the network when no platform is given", () => {
    const entry = (handle: string, platform?: string) => ({ handle, platform, proof_video_id: "100", criteria: [] });
    const args = parseFinish({
      answer: "x",
      creators: [entry("tt:@creator"), entry("ig:@creator"), entry("TT:creator"), entry("IG:@creator"), entry("ig:@creator", "tiktok")],
      close: [entry("tt:@near"), entry("IG:near")],
    });
    expect(args.creators.map((c) => [c.platform, c.handle])).toEqual([
      ["tiktok", "creator"],
      ["instagram", "creator"],
      ["tiktok", "creator"],
      ["instagram", "creator"],
      ["tiktok", "creator"],
    ]);
    expect(args.closeNamed.map((c) => [c.platform, c.handle])).toEqual([
      ["tiktok", "near"],
      ["instagram", "near"],
    ]);
  });

  it("are admitted by validation like a bare @handle", () => {
    const args = parseFinish({
      answer: "x",
      creators: [
        { handle: "tt:@ann", proof_video_id: "100", criteria: [] },
        { handle: "ig:@bea", proof_video_id: `reel:${REEL}`, criteria: [] },
      ],
    });
    const { failures, kept: admitted } = validateFinish(store(), args, { nowSec: NOW_SEC, notFound: [], wanted: null });
    expect(failures).toEqual([]);
    expect(admitted.creators.map((c) => [c.platform, c.handle])).toEqual([
      ["tiktok", "ann"],
      ["instagram", "bea"],
    ]);
  });
});
