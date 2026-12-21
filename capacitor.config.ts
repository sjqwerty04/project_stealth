import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.moviecally.app',
  appName: 'Selects',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#0A0A0B',
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#0A0A0B',
      launchShowDuration: 0,
      launchAutoHide: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0A0A0B',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
