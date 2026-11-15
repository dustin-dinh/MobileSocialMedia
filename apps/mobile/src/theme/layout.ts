import {
  Platform,
  useWindowDimensions,
  type PressableStateCallbackType,
  type ViewStyle,
} from 'react-native';

import { clayRadii } from './spacing';

/**
 * Wide-screen layout of the web build, after Instagram's web shell: a side
 * navigation instead of bottom tabs, pages centred in a column, the home feed
 * with a right column, messages and settings in two panes.
 */
export const webLayout = {
  /** From here the side navigation replaces the bottom tabs. */
  desktopMin: 768,
  /** From here the home feed gains its right column. */
  asideMin: 1160,
  /** From here the side navigation shows labels (below: an icon rail). */
  navLabelsMin: 1264,
  navWidth: 244,
  navRailWidth: 72,
  /** Feed, post detail, lists, forms. */
  feedWidth: 630,
  /** Right column of the home feed, and the gap before it. */
  asideWidth: 320,
  asideGap: 64,
  /** Profiles and other wide pages. */
  wideWidth: 935,
} as const;

const column = (maxWidth: number): ViewStyle => ({ alignSelf: 'center', maxWidth, width: '100%' });
const FEED_COLUMN = column(webLayout.feedWidth);
const WIDE_COLUMN = column(webLayout.wideWidth);

// A bottom sheet on a phone is a centred dialog on desktop.
const DIALOG_OVERLAY: ViewStyle = { alignItems: 'center', justifyContent: 'center', padding: 24 };
const DIALOG_SHEET: ViewStyle = {
  borderRadius: clayRadii.dialog,
  // The sheet is a Pressable (it swallows scrim taps); without this the whole dialog shows a hand cursor.
  cursor: 'auto',
  maxWidth: 480,
  overflow: 'hidden',
  width: '100%',
};

/**
 * True while a mouse is over a Pressable. react-native-web adds `hovered` to the
 * Pressable state; React Native's type has only `pressed`, and on phones this is false.
 */
export const isHovered = (state: PressableStateCallbackType): boolean =>
  Boolean((state as PressableStateCallbackType & { hovered?: boolean }).hovered);

export function useLayout() {
  const { width } = useWindowDimensions();
  // The wide-screen shell is for the web build; phones and tablets keep the tab layout.
  const isDesktop = Platform.OS === 'web' && width >= webLayout.desktopMin;

  return {
    isDesktop,
    /** Room for the home feed's right column. */
    hasAside: isDesktop && width >= webLayout.asideMin,
    /** The side navigation shows labels; otherwise it is an icon rail. */
    navLabels: isDesktop && width >= webLayout.navLabelsMin,
    /**
     * Put on a list's `contentContainerStyle` (or a page's inner view): centres
     * it at the feed width on desktop while the scroller keeps the full width,
     * so the page scrolls from anywhere. Undefined on phones.
     */
    feedColumn: isDesktop ? FEED_COLUMN : undefined,
    wideColumn: isDesktop ? WIDE_COLUMN : undefined,
    /** Add to a bottom sheet's overlay and sheet styles: a centred dialog on desktop. */
    dialogOverlay: isDesktop ? DIALOG_OVERLAY : undefined,
    dialogSheet: isDesktop ? DIALOG_SHEET : undefined,
  };
}
