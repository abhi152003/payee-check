export function movedEndpoint(current: string): string {
  const url = new URL(current);
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  else if (url.hostname === "127.0.0.1") url.hostname = "localhost";
  else if (url.searchParams.has("rotated")) url.searchParams.delete("rotated");
  else url.searchParams.set("rotated", "1");
  return url.toString();
}
