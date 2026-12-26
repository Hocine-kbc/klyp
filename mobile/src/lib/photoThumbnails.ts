import { Dimensions, Image, PixelRatio, Platform } from 'react-native';
import KlypPhotoThumbnails from '../../modules/klyp-photo-thumbnails';

const thumbnailCache = new Map<string, string>();
const displayCache = new Map<string, string>();
const thumbnailPending = new Map<string, Promise<string | null>>();
const displayPending = new Map<string, Promise<string | null>>();

function screenPixels(): { width: number; height: number } {
  const { width, height } = Dimensions.get('window');
  const scale = PixelRatio.get();
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function isSharpSize(width: number, height: number): boolean {
  return Math.max(width, height) >= 900;
}

async function uriIsSharp(uri: string): Promise<boolean> {
  try {
    const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
    });
    return isSharpSize(size.width, size.height);
  } catch {
    return true;
  }
}

export function nativeThumbnailModuleAvailable(): boolean {
  return Platform.OS === 'ios' && KlypPhotoThumbnails != null;
}

export function peekPhotoThumbnail(assetId: string): string | null {
  return displayCache.get(assetId) ?? thumbnailCache.get(assetId) ?? null;
}

export function peekPhotoDisplay(assetId: string): string | null {
  return displayCache.get(assetId) ?? null;
}

export async function getPhotoThumbnail(assetId: string): Promise<string | null> {
  if (!nativeThumbnailModuleAvailable()) return null;
  const cached = peekPhotoThumbnail(assetId);
  if (cached) return cached;
  const pending = thumbnailPending.get(assetId);
  if (pending) return pending;

  const request = (async () => {
    const size = screenPixels();
    const uri = await KlypPhotoThumbnails!.getThumbnail(assetId, size.width, size.height);
    if (uri) thumbnailCache.set(assetId, uri);
    return uri;
  })().finally(() => {
    thumbnailPending.delete(assetId);
  });

  thumbnailPending.set(assetId, request);
  return request;
}

export async function getPhotoDisplay(assetId: string): Promise<string | null> {
  if (!nativeThumbnailModuleAvailable()) return null;
  const cached = displayCache.get(assetId);
  if (cached) return cached;
  const pending = displayPending.get(assetId);
  if (pending) return pending;

  const request = (async () => {
    const size = screenPixels();
    const uri =
      typeof KlypPhotoThumbnails!.getDisplay === 'function'
        ? await KlypPhotoThumbnails!.getDisplay(assetId, size.width, size.height)
        : await KlypPhotoThumbnails!.getThumbnail(assetId, size.width, size.height);
    if (!uri) return null;
    if (await uriIsSharp(uri)) {
      displayCache.set(assetId, uri);
      thumbnailCache.set(assetId, uri);
      return uri;
    }
    thumbnailCache.set(assetId, uri);
    return uri;
  })().finally(() => {
    displayPending.delete(assetId);
  });

  displayPending.set(assetId, request);
  return request;
}

export async function getPhotoOriginal(assetId: string): Promise<string | null> {
  if (!nativeThumbnailModuleAvailable()) return null;
  const size = screenPixels();
  return KlypPhotoThumbnails!.getOriginal(assetId, size.width, size.height);
}

export async function prefetchPhotos(assetIds: string[]): Promise<void> {
  if (!nativeThumbnailModuleAvailable() || assetIds.length === 0) return;
  const size = screenPixels();
  if (typeof KlypPhotoThumbnails!.prefetch === 'function') {
    await KlypPhotoThumbnails!.prefetch(assetIds, size.width, size.height);
  }
  assetIds.slice(0, 2).forEach((assetId) => {
    void getPhotoDisplay(assetId);
  });
}
