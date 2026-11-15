import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { HomeScreen } from '../features/feed/screens/HomeScreen';
import { ConversationsScreen } from '../features/messages/screens/ConversationsScreen';
import { CreateScreen } from '../features/post/screens/CreateScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { SearchScreen } from '../features/search/screens/SearchScreen';
import { useLayout } from '../theme/layout';
import { ClayTabBar } from './ClayTabBar';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

export function MainTabNavigator() {
  const { isDesktop } = useLayout();

  return (
    <Tab.Navigator
      // Desktop web: the side navigation (DesktopShell) replaces the bottom tabs.
      tabBar={(props) => (isDesktop ? null : <ClayTabBar {...props} />)}
      // Cross-fade between tabs instead of an instant swap.
      screenOptions={{ animation: 'fade', headerShown: false }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Trang chủ' }} />
      <Tab.Screen name="Search" component={SearchScreen} options={{ title: 'Tìm kiếm' }} />
      <Tab.Screen name="Create" component={CreateScreen} options={{ title: 'Bài viết mới' }} />
      <Tab.Screen name="Messages" component={ConversationsScreen} options={{ title: 'Tin nhắn' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Trang cá nhân' }} />
    </Tab.Navigator>
  );
}
