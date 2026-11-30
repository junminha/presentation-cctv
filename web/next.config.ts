import type { NextConfig } from "next";
const config: NextConfig = {
  turbopack: {
    root: require("node:path").resolve(process.cwd(), ".."),
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};
export default config;
