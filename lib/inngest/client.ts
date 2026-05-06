import { Inngest } from "inngest";

const isInngestDevMode =
  process.env.INNGEST_DEV === "1" ||
  process.env.INNGEST_DEV === "true" ||
  process.env.NODE_ENV !== "production";

export const inngest = new Inngest({
  id: "sms-app",
  isDev: isInngestDevMode,
});
