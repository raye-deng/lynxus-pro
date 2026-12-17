import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

const require = createRequire(import.meta.url);

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  resolve: {
    alias: [{ find: /^react-native$/, replacement: require.resolve("react-native-web") }],
    dedupe: ["react", "react-dom"],
  },
  esbuild: { jsx: "automatic" },
  server: {
    host: "0.0.0.0",
    port: 5740,
    strictPort: true,
    fs: { allow: [fileURLToPath(new URL("../../..", import.meta.url))] },
  },
});
