/** An in-memory folder in the shape `readTrackFolder` takes. */
export function memoryFiles(name: string, contents: Record<string, string | Uint8Array>) {
  return {
    name,
    paths: Object.keys(contents),
    read: (path: string): Promise<Uint8Array> => {
      const content = contents[path];
      if (content === undefined) return Promise.reject(new Error(`no such file: ${path}`));
      return Promise.resolve(typeof content === 'string' ? new TextEncoder().encode(content) : content);
    },
  };
}
