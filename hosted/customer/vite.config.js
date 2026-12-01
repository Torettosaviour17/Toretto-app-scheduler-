import {defineConfig} from 'vite';

export default defineConfig({
  esbuild: {jsx:'automatic'},
  build: {assetsDir:'customer-assets'},
});
