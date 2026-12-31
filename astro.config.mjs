import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
export default defineConfig({
  site: "https://ai-chronicle-3tl.pages.dev",
  integrations: [react(), mdx()],
  devToolbar: { enabled: false },
  server: { port: 4321, host: "127.0.0.1" },
});
