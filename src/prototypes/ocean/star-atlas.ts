const STAR_ATLAS_URL = "/prototypes/ocean/starmap-2020.webp";

let cachedPromise: Promise<HTMLImageElement> | null = null;

export function loadStarAtlasImage(): Promise<HTMLImageElement> {
  if (!cachedPromise) {
    cachedPromise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to load NASA star atlas"));
      img.src = STAR_ATLAS_URL;
    }).catch((err) => {
      cachedPromise = null;
      throw err;
    });
  }
  return cachedPromise;
}
