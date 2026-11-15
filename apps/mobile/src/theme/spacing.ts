export const claySpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/**
 * Corner radii (design v2): soft and generous. 12 for controls, 16 for content
 * blocks, 14 for media inside a block, larger for layers that float. People are circles.
 */
export const clayRadii = {
  /** Buttons and text inputs. */
  control: 12,
  /** Content blocks. */
  card: 16,
  /** Photographs and videos inside a block. */
  media: 14,
  /** Small marks: tags, tooltips, thumbnails. */
  small: 8,
  /** Centered dialogs. */
  dialog: 20,
  /** Top corners of bottom sheets. */
  modal: 24,
  pill: 999,
  avatar: 999,
} as const;

export const clayDimensions = {
  minTouchTarget: 44,
  /** Horizontal page margin shared by every screen. */
  gutter: 16,
  /** Height of the bottom tab bar, without the safe-area inset. */
  tabBarHeight: 60,
} as const;
