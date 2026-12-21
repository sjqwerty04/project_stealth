import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.selects.film',
  appName: 'Selects',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#0A0A0B',
    // YouTube refuses the default Capacitor UA on a real iPhone. The simulator does not.
    overrideUserAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
    preferredContentMode: 'mobile',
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
