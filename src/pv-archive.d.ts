declare module 'virtual:pv-archive' {
  /** One legacy archive file: `path` relative to the archive root (`mt535/…`, `mt54x/<yyyyMMdd>/…`), byte `size` on disk. */
  const files: readonly { path: string; name: string; size: number; text: string }[];
  export default files;
}
