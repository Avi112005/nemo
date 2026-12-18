import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

type Kind = 'light' | 'medium' | 'heavy' | 'select' | 'success' | 'warning' | 'error';

export function haptic(kind: Kind = 'light') {
  if (Platform.OS === 'web') return;
  try {
    switch (kind) {
      case 'select':
        return void Haptics.selectionAsync();
      case 'success':
        return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'warning':
        return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      case 'error':
        return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      case 'medium':
        return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      case 'heavy':
        return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      default:
        return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {}
}
