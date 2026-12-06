import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WALLET } from "@/auth/tierCopy";
import { Reveal } from "@/components/Reveal";
import type { RevealResult } from "@/lib/reveal";

const render = (hasContact: boolean, result?: RevealResult, full = false) =>
  renderToStaticMarkup(createElement(Reveal, { handle: "maker.one", hasContact, result, onReveal: () => undefined, full }));
const revealed = (over: Partial<Extract<RevealResult, { kind: "revealed" }>>): RevealResult => ({ kind: "revealed", email: null, linkInBio: null, instagram: null, placeholder: false, ...over });

// About three in four creators have no public email (audit, 2026-12-05); their tile offered Reveal anyway.
describe("Reveal is offered only where there is a contact detail to reveal", () => {
  it("shows plain words and no button for a creator without public contact details, and for a Reveal that found none", () => {
    for (const html of [render(false), render(true, { kind: "none" })]) {
      expect(html).not.toContain("<button");
      expect(html).toContain(WALLET.noPublicContact);
    }
  });

  it("keeps the button for a creator with some, named for what it reveals", () => {
    expect(render(true)).toContain('aria-label="Reveal contact details for @maker.one"');
    expect(render(true, undefined, true)).toContain("Reveal contact</button>");
  });
});

describe("what a Reveal shows", () => {
  it("shows the email, the link in bio as host and path, and the Instagram handle linked to its profile", () => {
    const html = render(true, revealed({ email: "maker@example.com", linkInBio: "https://www.example.com/shop/", instagram: "maker.one" }));
    expect(html).toContain(">maker@example.com</span>");
    expect(html).toContain('<a href="https://www.example.com/shop/" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain(">example.com/shop</a>");
    expect(html).toContain('<a href="https://www.instagram.com/maker.one/" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain("IG</span> @maker.one</a>");
  });

  it("shows only what was found", () => {
    const html = render(true, revealed({ instagram: "maker.one" }));
    expect(html).not.toContain("font-mono");
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("never links a script or data address", () => {
    for (const linkInBio of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x"]) {
      const html = render(true, revealed({ linkInBio }));
      expect(html).not.toContain("<a ");
      expect(html.toLowerCase()).not.toContain("script:");
      expect(html).not.toContain("<script");
    }
  });
});
