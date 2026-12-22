// A `.masm` file is bundled as a string (the Text rule of wrangler.config.ts).
declare module "*.masm" {
  const value: string;
  export default value;
}
