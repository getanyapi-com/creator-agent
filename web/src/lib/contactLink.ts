/** A revealed link in bio, made safe to put in an href: only an http(s) address is a link, anything else is not shown as one. */
export function safeHref(link: string): string | null {
  const url = URL.parse(link);
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
}

/** A link written for reading: host and path, no scheme, no leading www., no trailing slash. */
export function readableLink(href: string): string {
  const url = new URL(href);
  const path = `${url.pathname}${url.search}`.replace(/\/$/, "");
  return `${url.host.replace(/^www\./, "")}${path}`;
}

/** The Instagram profile page of a revealed handle. */
export function instagramUrl(handle: string): string {
  return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
}
