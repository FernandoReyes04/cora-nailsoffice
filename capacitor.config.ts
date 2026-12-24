import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cora.nailsoffice',
  appName: 'CORA Nailsoffice',
  webDir: 'dist',
  ios: {
    contentInset: 'always',
    backgroundColor: '#FAF6F2',
    preferredContentMode: 'mobile',
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#C88A8E',
      sound: 'default',
    },
  },
};

export default config;
