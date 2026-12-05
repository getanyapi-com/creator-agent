import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WALLET } from "@/auth/tierCopy";
import { Reveal } from "@/components/Reveal";

// About three in four creators have no public email (audit, 2026-12-05); their tile offered Reveal anyway.
describe("Reveal is offered only where there is an email to reveal", () => {
  const render = (hasEmail: boolean) => renderToStaticMarkup(createElement(Reveal, { handle: "maker.one", hasEmail, result: undefined, onReveal: () => undefined }));

  it("shows plain words and no button for a creator without a public email", () => {
    const html = render(false);
    expect(html).not.toContain("<button");
    expect(html).toContain(WALLET.noPublicEmail);
  });

  it("keeps the button for a creator with one", () => {
    expect(render(true)).toContain('aria-label="Reveal email of @maker.one"');
  });
});
