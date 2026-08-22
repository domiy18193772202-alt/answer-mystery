import { readFile, writeFile } from 'node:fs/promises';

globalThis.Bun = {
  file(path) {
    return {
      async arrayBuffer() {
        const buffer = await readFile(path);
        return buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        );
      },
    };
  },
  async write(path, data) {
    await writeFile(path, data);
    return data.byteLength ?? data.length ?? 0;
  },
};
