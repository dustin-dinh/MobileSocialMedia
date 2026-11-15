import React, { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, Pressable } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clayColors } from '../theme/colors';
import { clayMotion, useReducedMotion } from '../theme/motion';
import { clayDimensions, clayRadii } from '../theme/spacing';
import { fontFamilies, tabularNums } from '../theme/typography';
import { ClayIcon, ClayIconName } from '../components/icons/ClayIcon';
import { ClayText } from '../components/ui/ClayText';
import { useUnreadMessages } from '../features/messages/unreadMessages';
import { themed } from '../theme/themed';

const TAB_ICONS: Record<string, { icon: ClayIconName; label: string }> = {
  Home: { icon: 'House', label: 'Trang chủ' },
  Search: { icon: 'MagnifyingGlass', label: 'Tìm kiếm' },
  Create: { icon: 'Plus', label: 'Đăng' },
  Messages: { icon: 'ChatCircle', label: 'Tin nhắn' },
  Profile: { icon: 'User', label: 'Cá nhân' },
};

/** A destination's icon on its indicator: a pale pill of the brand tint that grows in when the tab is chosen. */
function TabIcon({ badge, focused, icon }: { badge: number; focused: boolean; icon: ClayIconName }) {
  const reduced = useReducedMotion();
  const shown = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(shown, {
      duration: reduced ? 0 : focused ? clayMotion.base : clayMotion.fast,
      easing: clayMotion.easeOut,
      toValue: focused ? 1 : 0,
      useNativeDriver: true,
    }).start();
  }, [focused, reduced, shown]);

  return (
    <View style={styles.iconWrap}>
      <Animated.View
        style={[
          styles.indicator,
          {
            opacity: shown,
            transform: [{ scaleX: shown.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
          },
        ]}
      />
      {/* A View (positioned on the web) so the icon paints above the indicator behind it. */}
      <View>
        <ClayIcon
          name={icon}
          size={24}
          weight={focused ? 'fill' : 'regular'}
          color={focused ? clayColors.tabBarIconActive : clayColors.tabBarIcon}
        />
      </View>
      {badge > 0 ? (
        <View style={styles.badge}>
          <ClayText variant="meta" style={styles.badgeText}>
            {badge > 99 ? '99+' : badge}
          </ClayText>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Bottom tab bar: four destinations with short labels around the create action.
 * The chosen tab is said three ways (a tinted pill behind a filled icon, the
 * brand hue, a heavier label); creating a post is a solid brand block in the
 * middle, the one filled shape in the bar. It sits in the layout (not floating),
 * so screens need no extra bottom padding, and it absorbs the bottom safe-area
 * inset (iOS home indicator, Android gesture bar). Every target is a fifth of
 * the width and 60 high.
 */
export function ClayTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const unreadCount = useUnreadMessages();

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const { options } = descriptors[route.key];
        const tabMeta = TAB_ICONS[route.name] ?? { icon: 'House', label: route.name };
        const isCreate = route.name === 'Create';

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        const onLongPress = () => {
          navigation.emit({
            type: 'tabLongPress',
            target: route.key,
          });
        };

        return (
          <Pressable
            key={route.key}
            accessibilityRole={isCreate ? 'button' : 'tab'}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? tabMeta.label}
            accessibilityState={{ selected: isFocused }}
            onPress={onPress}
            onLongPress={onLongPress}
            style={({ pressed }) => [styles.tabButton, pressed && styles.tabButtonPressed]}
          >
            {isCreate ? (
              <View style={styles.create}>
                <ClayIcon name={tabMeta.icon} size={24} weight="bold" color={clayColors.onPrimary} />
              </View>
            ) : (
              <>
                <TabIcon
                  badge={route.name === 'Messages' ? unreadCount : 0}
                  focused={isFocused}
                  icon={tabMeta.icon}
                />
                <ClayText
                  numberOfLines={1}
                  style={[styles.label, isFocused && styles.labelActive]}
                  variant="meta"
                >
                  {tabMeta.label}
                </ClayText>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  // A ring of the bar's own colour keeps the count clear of the icon under it.
  badge: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderColor: clayColors.tabBarBg,
    borderRadius: clayRadii.pill,
    borderWidth: 2,
    height: 20,
    justifyContent: 'center',
    left: 30,
    minWidth: 20,
    paddingHorizontal: 4,
    position: 'absolute',
    top: -4,
  },
  badgeText: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
    lineHeight: 16,
    ...tabularNums,
  },
  container: {
    backgroundColor: clayColors.tabBarBg,
    borderTopColor: clayColors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 8,
  },
  create: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderRadius: clayRadii.control,
    height: 36,
    justifyContent: 'center',
    width: 48,
  },
  iconWrap: {
    alignItems: 'center',
    height: 30,
    justifyContent: 'center',
    width: 56,
  },
  indicator: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    backgroundColor: clayColors.primarySoft,
    borderRadius: clayRadii.pill,
  },
  label: {
    color: clayColors.tabBarIcon,
    fontFamily: fontFamilies.medium,
    marginTop: 2,
  },
  labelActive: {
    color: clayColors.primaryText,
    fontFamily: fontFamilies.semiBold,
  },
  tabButton: {
    alignItems: 'center',
    flex: 1,
    height: clayDimensions.tabBarHeight,
    justifyContent: 'center',
    minWidth: clayDimensions.minTouchTarget,
  },
  tabButtonPressed: {
    opacity: 0.6,
  },
}));
