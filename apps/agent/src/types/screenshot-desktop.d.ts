declare module 'screenshot-desktop' {
  type Options = { format?: 'png' | 'jpg'; screen?: number | string };
  function screenshot(options?: Options): Promise<Buffer>;
  export default screenshot;
}
