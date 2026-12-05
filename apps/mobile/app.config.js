const driver = process.env.EXPO_PUBLIC_APP_ROLE === 'driver';
module.exports = {
  expo: {
    name: driver ? 'JUST RIDE Driver' : 'JUST RIDE Passenger',
    platforms: ['android', 'ios'],
    slug: driver ? 'justride-driver' : 'justride-passenger',
    version: '0.2.0',
    icon: '../../packages/brand/icon.png',
    backgroundColor: '#111111',
    scheme: driver ? 'justride-driver' : 'justride-passenger',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: 'local.justride.' + (driver ? 'driver' : 'passenger'),
      infoPlist: {
        NSLocationWhenInUseUsageDescription: driver
          ? 'Update your location while online in the driver application.'
          : 'Find the nearest available pickup street.',
      },
    },
    android: { package: 'local.justride.' + (driver ? 'driver' : 'passenger') },
    plugins: ['expo-secure-store', 'expo-notifications', 'expo-location'],
  },
};
