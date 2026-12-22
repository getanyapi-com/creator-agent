import { foldDigits } from "../contacts.ts";
import type { EvidenceStore } from "../evidence.ts";
import { normalizeHandle } from "../platform.ts";
import type { Check } from "./checks.ts";
import { evidenceText } from "./evidenceText.ts";
import { countedIn, statedIn, unknownFigures, type KnownFigures } from "./figures.ts";

/** What free text the model wrote may mention: creators in evidence, and names and numbers the evidence holds. */
export interface TextRules {
  handles: Set<string>;
  /** The question and every text in the evidence, lowercased. */
  text: string;
  figures: KnownFigures;
}

/** The rules for one answer's text; `notFound`: the handles the run looked for and did not find. */
export function textRules(store: EvidenceStore, checks: Check[], question: string, nowSec: number, notFound: readonly string[] = []): TextRules {
  const snapshot = store.snapshot();
  const text = `${question.toLowerCase()}\n${evidenceText(snapshot)}`;
  return {
    handles: new Set([...snapshot.videos.map((v) => v.author), ...snapshot.creators.map((c) => c.handle)].filter((h) => !notFound.includes(h))),
    text,
    figures: { stated: new Set([...statedIn(text), ...checks.map((c) => Number(c.value))]), counted: countedIn(store, nowSec) },
  };
}

const MENTION = /(?<![\w.@])@([A-Za-z0-9._]{1,30})/g;

export interface TextProblems {
  figures: string[];
  handles: string[];
}

/** The figures and @handles in a text that the rules do not admit. Digits of every script are read as digits first (round 4, B2). */
export function textProblems(raw: string, rules: TextRules): TextProblems {
  const text = foldDigits(raw.normalize("NFKC"));
  const handles = [...text.matchAll(MENTION)]
    .map((m) => normalizeHandle((m[1] ?? "").replace(/\.+$/, "")))
    .filter((h) => !rules.handles.has(h))
    .map((h) => `@${h}`);
  return { figures: unknownFigures(text.replace(MENTION, " "), rules.figures), handles };
}

/** Where a sentence ends: after a full stop, question or exclamation mark, but not after a list's number or an abbreviation. */
const SENTENCE_END = /(?<=[.!?])(?<!^\d{1,2}\.)(?<!\b(?:e\.g|i\.e|vs|dr|mr|mrs|ms|st)\.)\s+/i;

/**
 * A text's sentences. One that starts a line of its own (a list item, a new paragraph) keeps the line break as its first
 * character, so joining the ones that stay keeps the lines: five ideas once came out as one paragraph (audit of 2026-12-21).
 */
export function splitSentences(text: string): string[] {
  return text.split("\n").flatMap((line, i) => {
    const sentences = line.trim().split(SENTENCE_END).map((s) => s.trim()).filter(Boolean);
    return sentences.map((s, j) => (i > 0 && j === 0 ? `\n${s}` : s));
  });
}

/** Keeps only the sentences with no figure and no creator outside the evidence. */
export function keepSupportedSentences(text: string, rules: TextRules): string {
  return splitSentences(text)
    .filter((sentence) => {
      const p = textProblems(sentence, rules);
      return p.figures.length === 0 && p.handles.length === 0;
    })
    .join(" ");
}
