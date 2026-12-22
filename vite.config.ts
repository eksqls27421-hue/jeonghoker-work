import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// base './' : 어느 주소 아래에 올려도 그대로 열린다
export default defineConfig({ base: "./", plugins: [react()] });
