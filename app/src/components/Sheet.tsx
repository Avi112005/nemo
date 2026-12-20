import { useEffect, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { C, R } from '@/theme';
import { Txt } from './ui';

/**
 * Bottom sheet used by every add/edit flow (rendered in a transparentModal route).
 * Slides up with a spring, dims the screen, closes on backdrop tap or a downward swipe.
 */
export function Sheet({ title, subtitle, children, footer, onClose }: { title?: string; subtitle?: string; children: ReactNode; footer?: ReactNode; onClose?: () => void }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(height);
  const dim = useSharedValue(0);

  useEffect(() => {
    y.value = withSpring(0, { damping: 22, stiffness: 220, mass: 0.9 });
    dim.value = withTiming(1, { duration: 220 });
  }, [y, dim]);

  const close = () => {
    dim.value = withTiming(0, { duration: 180 });
    y.value = withTiming(height, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(finish)();
    });
  };
  const finish = () => {
    onClose?.();
    if (router.canGoBack()) router.back();
  };

  const pan = Gesture.Pan()
    .activeOffsetY(12)
    .onUpdate((e) => {
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(close)();
      else y.value = withSpring(0, { damping: 20, stiffness: 240 });
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value * 0.42 }));

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B1A18' }, dimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Animated.View style={[styles.sheet, { maxHeight: height * 0.92, paddingBottom: Math.max(insets.bottom, 16) }, sheetStyle]}>
          <GestureDetector gesture={pan}>
            <View style={{ paddingTop: 10, paddingBottom: 6, alignItems: 'center' }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line }} />
            </View>
          </GestureDetector>
          {title ? (
            <View style={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 8 }}>
              <Txt v="h2">{title}</Txt>
              {subtitle ? (
                <Txt v="bodySm" style={{ marginTop: 4 }}>
                  {subtitle}
                </Txt>
              ) : null}
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: 22, paddingTop: 8 }}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

export const sheetClose = () => router.canGoBack() && router.back();

const styles = StyleSheet.create({
  // flexShrink lets a tall form scroll inside the space the keyboard leaves.
  sheet: { flexShrink: 1, backgroundColor: C.paper, borderTopLeftRadius: R.xl + 4, borderTopRightRadius: R.xl + 4, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
