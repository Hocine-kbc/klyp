import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Fill, ImageShader, Shader, Skia, useImage } from '@shopify/react-native-skia';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { DUST_SKSL } from './dustShader';
import { getPhotoDisplay, getPhotoThumbnail, peekPhotoThumbnail } from '../lib/photoThumbnails';

// Marge autour de la carte pour que les grains puissent en sortir.
const PAD = 160;
const effect = Skia.RuntimeEffect.Make(DUST_SKSL);

export interface DustProps {
  assetId: string;
  /** Utilisé quand le module natif ne fournit pas de fichier (Android). */
  src: string;
  width: number;
  height: number;
  progress: SharedValue<number>;
  /** Passe à 1 quand la poussière peut remplacer la photo. */
  ready: SharedValue<number>;
}

export function Dust({ assetId, src, width, height, progress, ready }: DustProps) {
  // Skia ne lit pas un identifiant d'asset : il faut attendre le fichier, avant le swipe.
  const [uri, setUri] = useState(() => peekPhotoThumbnail(assetId));
  useEffect(() => {
    if (uri) return undefined;
    let alive = true;
    getPhotoThumbnail(assetId)
      .catch(() => null)
      .then((found) => found ?? getPhotoDisplay(assetId))
      .catch(() => null)
      .then((found) => {
        if (alive) setUri(found ?? src);
      });
    return () => {
      alive = false;
    };
  }, [assetId, src, uri]);
  const image = useImage(uri);

  useEffect(() => {
    ready.set(image && effect ? 1 : 0);
  }, [image, ready]);

  const uniforms = useDerivedValue(
    () => ({ origin: [PAD, PAD], size: [width, height], progress: progress.value }),
    [width, height]
  );
  const style = useAnimatedStyle(() => ({
    opacity: progress.value > 0 && ready.value ? 1 : 0,
  }));

  if (!image || !effect) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.layer, { width: width + PAD * 2, height: height + PAD * 2 }, style]}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Fill>
          <Shader source={effect} uniforms={uniforms}>
            <ImageShader image={image} fit="cover" rect={{ x: PAD, y: PAD, width, height }} />
          </Shader>
        </Fill>
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: -PAD, top: -PAD },
});
