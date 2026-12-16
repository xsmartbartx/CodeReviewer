import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  { ignores: [".next/**", "dist/**", "node_modules/**", "drizzle/**", "next-env.d.ts", "public/nexora-chrome/**"] },
];

export default config;
