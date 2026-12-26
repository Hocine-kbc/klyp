import React, { useEffect, useId, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, FeGaussianBlur, Filter, LinearGradient, Rect, Stop } from 'react-native-svg';

function hexToRgb(hex: string) {
  const value = hex.replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16) / 255,
    g: parseInt(value.slice(2, 4), 16) / 255,
    b: parseInt(value.slice(4, 6), 16) / 255,
  };
}

function rgbToHex(r: number, g: number, b: number) {
  const toHex = (channel: number) =>
    Math.round(Math.min(1, Math.max(0, channel)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function shiftHue(hex: string, degrees: number) {
  const { r, g, b } = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));

  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
  }

  h = (h + degrees + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) [rp, gp, bp] = [c, x, 0];
  else if (h < 120) [rp, gp, bp] = [x, c, 0];
  else if (h < 180) [rp, gp, bp] = [0, c, x];
  else if (h < 240) [rp, gp, bp] = [0, x, c];
  else if (h < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return rgbToHex(rp + m, gp + m, bp + m);
}

export function KlypLoader({ size = 160 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const gradientId = `klypGlow${uid}`;
  const filterId = `klypBlur${uid}`;
  const spin = useSharedValue(0);
  const [hue, setHue] = useState(0);
  const scale = size / 160;

  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: 2000, easing: Easing.linear }), -1, false);
  }, [spin]);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      setHue((((Date.now() - started) / 3000) * 360) % 360);
    }, 40);
    return () => clearInterval(timer);
  }, []);

  const colors = useMemo(
    () => ({
      start: shiftHue('#ff7402', hue),
      mid: shiftHue('#ffe700', hue),
      end: shiftHue('#fff55e', hue),
    }),
    [hue]
  );

  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <View style={[styles.stage, { width: size + 28, height: size + 28 }]}>
      <View style={[styles.shadow, { transform: [{ scale }] }]}>
        <View style={styles.loader}>
          <Animated.View style={[styles.glow, glowStyle]}>
            <Svg width={160} height={160}>
              <Defs>
                <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0" stopColor={colors.start} />
                  <Stop offset="0.5" stopColor={colors.mid} />
                  <Stop offset="1" stopColor={colors.end} />
                </LinearGradient>
                <Filter id={filterId} x="-30%" y="-30%" width="160%" height="160%">
                  <FeGaussianBlur stdDeviation={12} />
                </Filter>
              </Defs>
              <Rect
                x="8"
                y="8"
                width="144"
                height="144"
                fill={`url(#${gradientId})`}
                filter={`url(#${filterId})`}
              />
            </Svg>
          </Animated.View>
          <View style={styles.core} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shadow: {
    width: 168,
    height: 168,
    borderRadius: 84,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 10, height: 10 },
  },
  loader: {
    width: 168,
    height: 168,
    borderRadius: 84,
    borderWidth: 4,
    borderColor: '#282828',
    overflow: 'hidden',
    backgroundColor: '#1c1c1c',
  },
  glow: {
    ...StyleSheet.absoluteFill,
  },
  core: {
    position: 'absolute',
    top: 25,
    left: 25,
    right: 25,
    bottom: 25,
    borderRadius: 55,
    backgroundColor: '#212121',
    borderWidth: 2,
    borderColor: '#292929',
  },
});
