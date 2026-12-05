import { PRODUCT_NAME_WITH_PROVIDER, PROMISE } from "@/lib/brand";

/** The social preview's size: lurk's opengraph-image.png, twice the 1200 by 630 card the large link preview shows. */
export const SOCIAL_SIZE = { width: 2400, height: 1260 };

/** What the social preview shows, for people who cannot see it. */
export const SOCIAL_ALT = `${PRODUCT_NAME_WITH_PROVIDER}: a mascot watching a reel on a phone, beside the line "${PROMISE}"`;
