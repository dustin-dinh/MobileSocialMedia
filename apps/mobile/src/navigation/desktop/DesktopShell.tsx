import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ComposeDialog } from '../../features/post/components/ComposeDialog';
import { clayColors } from '../../theme/colors';
import { useLayout } from '../../theme/layout';
import { useActiveRoute } from '../routeStore';
import { Sidebar } from './Sidebar';
import { themed } from '../../theme/themed';

/**
 * Frame of the signed-in app. On desktop web it puts the side navigation
 * beside the screens and hosts the new-post dialog; on phones it adds nothing
 * (the tree keeps one shape, so resizing across the breakpoint never remounts
 * the screens).
 */
export function DesktopShell({ children }: { children: ReactNode }) {
  const { isDesktop, navLabels } = useLayout();
  const route = useActiveRoute();
  // The story viewer takes the whole window.
  const showSidebar = isDesktop && route?.name !== 'StoryViewer';

  return (
    <View style={styles.row}>
      {showSidebar ? <Sidebar showLabels={navLabels} /> : null}
      <View style={styles.main}>{children}</View>
      {isDesktop ? <ComposeDialog /> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  main: {
    flex: 1,
  },
  row: {
    backgroundColor: clayColors.canvas,
    flex: 1,
    flexDirection: 'row',
  },
}));
