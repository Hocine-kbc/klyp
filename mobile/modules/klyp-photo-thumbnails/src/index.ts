import { requireOptionalNativeModule } from 'expo-modules-core';

export interface KlypPhotoThumbnailsModule {
  getThumbnail(assetId: string, width: number, height: number): Promise<string | null>;
  getDisplay(assetId: string, width: number, height: number): Promise<string | null>;
  getOriginal(assetId: string, width: number, height: number): Promise<string | null>;
  prefetch?(assetIds: string[], width: number, height: number): Promise<void>;
}

export default requireOptionalNativeModule<KlypPhotoThumbnailsModule>('KlypPhotoThumbnails');
