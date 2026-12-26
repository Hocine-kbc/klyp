import React from 'react';
import { View } from 'react-native';

const STYLE_ID = 'klyp-loader-style';

function ensureLoaderStyles() {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `
    .klyp-loader {
      position: relative;
      width: 160px;
      height: 160px;
      flex-shrink: 0;
      isolation: isolate;
      z-index: 0;
      border: 4px solid #282828;
      overflow: hidden;
      border-radius: 50%;
      box-shadow: -5px -5px 5px rgba(255, 255, 255, 0.1),
        10px 10px 10px rgba(0, 0, 0, 0.4),
        inset -5px -5px 5px rgba(255, 255, 255, 0.2),
        inset 10px 10px 10px rgba(0, 0, 0, 0.4);
    }
    .klyp-loader:before {
      content: "";
      position: absolute;
      top: 25px;
      left: 25px;
      right: 25px;
      bottom: 25px;
      z-index: 10;
      background: #212121;
      border-radius: 50%;
      border: 2px solid #292929;
      box-shadow: inset -2px -2px 5px rgba(255, 255, 255, 0.2),
        inset 3px 3px 5px rgba(0, 0, 0, 0.5);
    }
    .klyp-loader span {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background-image: linear-gradient(
        -225deg,
        #ff7402 0%,
        #ffe700 50%,
        #fff55e 100%
      );
      filter: blur(20px);
      z-index: -1;
      animation: klyp-loader-spin 2s linear infinite, klyp-loader-hue 3s linear infinite;
    }
    @keyframes klyp-loader-spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
    @keyframes klyp-loader-hue {
      0% { filter: blur(20px) hue-rotate(0deg); }
      100% { filter: blur(20px) hue-rotate(360deg); }
    }
  `;
}

export function KlypLoader({ size = 160 }: { size?: number }) {
  ensureLoaderStyles();
  const scale = size / 160;

  return (
    <View
      style={{
        width: size + 28,
        height: size + 28,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      <div
        className="klyp-loader"
        style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}
      >
        <span />
      </div>
    </View>
  );
}
