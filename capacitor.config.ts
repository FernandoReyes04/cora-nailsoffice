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
  server: {
    androidScheme: 'https',
  },
};

export default config;
