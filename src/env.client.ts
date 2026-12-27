export const isDevelopment = process.env.NODE_ENV === "development";
export const isProduction = process.env.NODE_ENV === "production";

export function getConvexUrl(): string {
  const raw = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!raw) {
    throw new Error("Missing NEXT_PUBLIC_CONVEX_URL environment variable.");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Invalid NEXT_PUBLIC_CONVEX_URL environment variable.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_CONVEX_URL must use http: or https:.");
  }
  return raw;
}
