import { defineConfig, transformWithOxc } from "vite";
import react from "@vitejs/plugin-react";

// Vite ima poseban pretvorbeni korak jer React JSX ostaje u .js izvorima izvan prepoznatih komponenti.
export default defineConfig({
  base: "./",
  optimizeDeps: {
    entries: ["index.html"],
    include: ["react", "react-dom/client", "react/jsx-runtime", "tone"],
    rolldownOptions: { moduleTypes: { ".js": "jsx" } },
  },
  plugins: [{
    name: "jsx-in-source-js",
    enforce: "pre",
    async transform(code, id) {
      if (!/\/src\/(?:components\/[^/]+|App|main)\.js$/.test(id)) return null;
      return transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" } });
    },
  }, react()],
});
