export async function checkedFetch(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load ' + new URL(url).pathname.split('/').pop());
  return response;
}

export async function readGzip(url) {
  const response = await checkedFetch(url);
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function readGzipJson(url) {
  return JSON.parse(new TextDecoder().decode(await readGzip(url)));
}

export const readJson = async url => (await checkedFetch(url)).json();
