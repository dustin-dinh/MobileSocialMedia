import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClayIcon, type ClayIconName } from '../../../components/icons/ClayIcon';
import { BrandGradient } from '../../../components/ui/BrandGradient';
import { ClayText } from '../../../components/ui/ClayText';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { useLayout, webLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii } from '../../../theme/spacing';
import { tabularNums } from '../../../theme/typography';
import { AuthBrand } from './AuthBrand';
import { AuthLink } from './AuthLink';
import { themed } from '../../../theme/themed';

type AuthScreenContainerProps = {
  /** Phone: the one hero moment (Login): a gradient block with the lockup and this line. */
  about?: string;
  /** Replaces the lockup with a back link on screens deeper in a flow. */
  back?: { label: string; onPress: () => void };
  children: ReactNode;
  /** Desktop (wide windows): the product panel left of the form, on the brand gradient. */
  desktopAside?: ReactNode;
  /** Desktop: a quiet row under the page (Login's legal links). */
  desktopFooter?: ReactNode;
  footerActionLabel?: string;
  footerPrompt?: string;
  /** A mark for what this step is about, in a tinted circle above the title. */
  icon?: ClayIconName;
  onFooterAction?: () => void;
  /** Where this screen sits in a multi-screen flow. */
  step?: { current: number; total: number };
  subtitle?: string;
  title: string;
};

/**
 * Signed-out frame: lockup or back link, the screen's h1, the form, and a footer link at the bottom.
 * On desktop the form is a white block centred in the window (the lockup above it), or, with
 * `desktopAside` in a window wide enough, the right half of one card whose left half is the product panel.
 */
export function AuthScreenContainer({
  about,
  back,
  children,
  desktopAside,
  desktopFooter,
  footerActionLabel,
  footerPrompt,
  icon,
  onFooterAction,
  step,
  subtitle,
  title,
}: AuthScreenContainerProps) {
  const { hasAside, isDesktop } = useLayout();
  const isSplit = hasAside && Boolean(desktopAside);

  const backLink = back ? (
    <AuthLink
      accessibilityLabel="Back"
      color={clayColors.text}
      icon={<ClayIcon color={clayColors.text} name="CaretLeft" size={20} />}
      label={back.label}
      onPress={back.onPress}
      style={[styles.back, isDesktop && styles.backInBlock]}
    />
  ) : null;

  const lead = (
    <>
      {step ? (
        <View
          accessibilityLabel={`Bước ${step.current} trên ${step.total}`}
          accessible
          style={styles.step}
        >
          <ClayText style={tabularNums} variant="caption">
            Bước {step.current}/{step.total}
          </ClayText>
          <View style={styles.stepTrack}>
            {Array.from({ length: step.total }, (_, index) => (
              <View key={index} style={[styles.stepBar, index < step.current && styles.stepBarDone]} />
            ))}
          </View>
        </View>
      ) : null}
      {icon ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.badge, isDesktop && !isSplit && !back && !step && styles.badgeFirst]}
        >
          <ClayIcon color={clayColors.primary} name={icon} size={24} />
        </View>
      ) : null}
    </>
  );

  const heading = (
    <View
      style={[
        styles.heading,
        icon
          ? styles.headingAfterBadge
          : isDesktop && !isSplit && (back ? styles.headingAfterBack : styles.headingFirst),
      ]}
    >
      <ClayText level={1} variant="title">
        {title}
      </ClayText>
      {subtitle ? (
        <ClayText variant="body" style={styles.subtitle}>
          {subtitle}
        </ClayText>
      ) : null}
    </View>
  );

  const footer =
    footerActionLabel && onFooterAction ? (
      <View style={[styles.footer, isDesktop && (isSplit ? styles.footerInBlock : styles.footerBelowBlock)]}>
        {footerPrompt ? (
          <ClayText variant="body" style={styles.secondaryText}>
            {footerPrompt}
          </ClayText>
        ) : null}
        <AuthLink label={footerActionLabel} onPress={onFooterAction} />
      </View>
    ) : null;

  const page = !isDesktop ? (
    <View style={styles.content}>
      {about ? (
        <BrandGradient style={styles.hero}>
          <AuthBrand tone="onGradient" />
          <ClayText style={styles.heroText} variant="title">
            {about}
          </ClayText>
        </BrandGradient>
      ) : (
        <View style={styles.topRow}>{backLink ?? <AuthBrand />}</View>
      )}
      {lead}
      {heading}
      {children}
      {footer}
    </View>
  ) : isSplit ? (
    <>
      <View style={[clayStyles.raisedCard, styles.split]}>
        <BrandGradient style={styles.panel}>{desktopAside}</BrandGradient>
        <View style={styles.formSide}>
          <View style={styles.topRow}>{backLink ?? <AuthBrand />}</View>
          {lead}
          {heading}
          {children}
          {footer}
        </View>
      </View>
      {desktopFooter}
    </>
  ) : (
    <>
      <View style={styles.column}>
        <View style={styles.brandAbove}>
          <AuthBrand />
        </View>
        <View style={[clayStyles.raisedCard, styles.block]}>
          {backLink}
          {lead}
          {heading}
          {children}
        </View>
        {footer}
      </View>
      {/* Outside the 400 column: three links do not fit in it on one line. */}
      {desktopFooter}
    </>
  );

  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoider}
      >
        <ScrollView
          contentContainerStyle={isDesktop ? styles.desktopPage : styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={isDesktop}
        >
          {page}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const BLOCK_WIDTH = 400;
const FORM_WIDTH = 415;

const styles = themed(() => StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    marginLeft: -4,
  },
  // The link's 44px target would leave the label lower than the block's 32 padding.
  backInBlock: {
    marginTop: -12,
  },
  badge: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    marginTop: 24,
    width: 48,
  },
  badgeFirst: {
    marginTop: 0,
  },
  block: {
    padding: 32,
    width: '100%',
  },
  brandAbove: {
    alignItems: 'center',
    marginBottom: 24,
  },
  column: {
    maxWidth: BLOCK_WIDTH,
    width: '100%',
  },
  content: {
    alignSelf: 'center',
    flexGrow: 1,
    maxWidth: 480,
    width: '100%',
  },
  desktopPage: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    justifyContent: 'center',
    // Sits at the bottom of a tall screen, 24 below the form on a short one.
    marginTop: 'auto',
    paddingTop: 24,
  },
  footerBelowBlock: {
    marginTop: 12,
    paddingTop: 0,
  },
  footerInBlock: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
    marginTop: 24,
    paddingTop: 12,
  },
  formSide: {
    padding: 32,
    width: FORM_WIDTH,
  },
  heading: {
    marginBottom: 24,
    marginTop: 24,
  },
  headingAfterBadge: {
    marginTop: 16,
  },
  headingAfterBack: {
    marginTop: 12,
  },
  headingFirst: {
    marginTop: 0,
  },
  hero: {
    borderRadius: clayRadii.modal,
    gap: 16,
    marginTop: 8,
    padding: 20,
  },
  heroText: {
    color: clayColors.onPrimary,
  },
  keyboardAvoider: {
    flex: 1,
  },
  panel: {
    flex: 1,
  },
  safeArea: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 16,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: 8,
  },
  secondaryText: {
    color: clayColors.textSecondary,
  },
  split: {
    borderRadius: clayRadii.modal,
    flexDirection: 'row',
    maxWidth: webLayout.wideWidth,
    overflow: 'hidden',
    width: '100%',
  },
  step: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  stepBar: {
    backgroundColor: clayColors.primaryTrack,
    borderRadius: 2,
    height: 4,
    width: 24,
  },
  stepBarDone: {
    backgroundColor: clayColors.primary,
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 4,
  },
  subtitle: {
    color: clayColors.textSecondary,
    marginTop: 8,
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: clayDimensions.minTouchTarget,
  },
}));
