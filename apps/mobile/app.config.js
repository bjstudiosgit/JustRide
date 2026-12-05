const driver = process.env.EXPO_PUBLIC_APP_ROLE === 'driver';
module.exports = {
  expo: {
    name: driver ? 'DirectRide Driver' : 'DirectRide Passenger',
    platforms: ['android', 'ios'],
    slug: driver ? 'directride-driver' : 'directride-passenger',
    version: '0.1.0',
    scheme: driver ? 'directride-driver' : 'directride-passenger',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: 'local.directride.' + (driver ? 'driver' : 'passenger'),
      infoPlist: {
        NSLocationWhenInUseUsageDescription: driver
          ? 'Update your location while online in the driver application.'
          : 'Find the nearest available pickup street.',
      },
    },
    android: { package: 'local.directride.' + (driver ? 'driver' : 'passenger') },
    plugins: ['expo-secure-store', 'expo-notifications', 'expo-location'],
  },
};
