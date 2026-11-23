"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useViewState } from "@/dev/useViewState";

/** The head tags whose image draws the logo, and the attribute holding each one's address. */
const LOGO_IMAGES: [selector: string, attribute: string][] = [
  ['link[rel="icon"]', "href"],
  ['link[rel="apple-touch-icon"]', "href"],
  ['meta[property="og:image"]', "content"],
  ['meta[name="twitter:image"]', "content"],
];

/**
 * Dev only: points the tab icon, the home screen icon and the social preview at the logo the dev bar has chosen,
 * so switching logos changes the browser tab too, without a reload. The layout's metadata names the default.
 */
export function BrandHead() {
  const [{ logo }] = useViewState();
  const pathname = usePathname();
  useEffect(() => {
    for (const [selector, attribute] of LOGO_IMAGES) {
      for (const element of document.head.querySelectorAll(selector)) {
        const value = element.getAttribute(attribute);
        if (value === null) continue;
        const url = new URL(value, window.location.href);
        url.searchParams.set("logo", logo.id);
        element.setAttribute(attribute, url.href);
      }
    }
  }, [logo.id, pathname]);
  return null;
}
