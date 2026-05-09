import { defineConfig, Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import path from "path";
import fs from "fs";

function copyScriptAssets(): Plugin {
  return {
    name: 'copy-script-assets',
    apply: 'build',
    writeBundle(options) {
      const srcDir = path.resolve(__dirname, 'src/scripts');
      const outDir = path.resolve(__dirname, options.dir || 'lib-dist');
      const destDir = path.join(outDir, 'scripts');

      if (!fs.existsSync(srcDir)) {
        return;
      }

      fs.mkdirSync(destDir, { recursive: true });
      fs.cpSync(srcDir, destDir, { recursive: true });
    },
  };
}

export default defineConfig(() => {
  const baseConfig = {
    plugins: [vue()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
  };

  return {
    ...baseConfig,
    build: {
      outDir: 'lib-dist',
      emptyOutDir: false,
      copyPublicDir: false,
      assetsInlineLimit: 0,
      lib: {
        entry: path.resolve(__dirname, "src/index.ts"),
        name: "DualTagReader",
        formats:['es','cjs'],
        fileName: (format) => `vue-dualtag-reader.${format}.js`,
      },
      rollupOptions: {
        external: ["vue"],
        output: {
          globals: {
            vue: "Vue",
          },
        },
      },
    },
    define: {
      __DEV__: true,
    },
    plugins: [copyScriptAssets()],
  };
});
