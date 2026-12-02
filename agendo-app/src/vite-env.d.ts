/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Version de l'app, injectée par Vite depuis package.json */
declare const __APP_VERSION__: string;

declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
