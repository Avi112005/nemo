import { Alert, Platform } from 'react-native';

/** Native confirm dialog; window.confirm on web. Resolves true when confirmed. */
export function confirm(title: string, message: string, ok = 'Delete', destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]),
  );
}
