import { foldDigits } from "../contacts.ts";
import { normalizeHandle } from "../platform.ts";
import { unknownFigures, type KnownFigures } from "./figures.ts";

/** What free text the model wrote may mention: creators in evidence, and numbers the evidence holds. */
export interface TextRules {
  handles: Set<string>;
  figures: KnownFigures;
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

/** A text's sentences, split after a full stop, question or exclamation mark. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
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
