/** True in `next dev`, false in a production build, where the dev controls and URL overrides do not exist. */
export const DEV_TOOLS = process.env.NODE_ENV !== "production";
