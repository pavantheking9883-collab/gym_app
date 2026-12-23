import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tfcigym.app',
  appName: 'TFC I GYM',
  webDir: 'www',
  server: {
    url: 'https://tfci-gym-pwa.vercel.app',
    cleartext: false,
    allowNavigation: ['tfci-gym-pwa.vercel.app', 'tfci-gym-api.onrender.com'],
  },
  android: {
    backgroundColor: '#000000',
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#facc15',
      sound: 'beep.wav',
    },
  },
};

export default config;
