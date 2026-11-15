import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast, ToastHost } from '../../components/common/toast';
import { ClayIcon } from '../../components/icons/ClayIcon';
import { ClayButton } from '../../components/ui/ClayButton';
import { ClaySurface } from '../../components/ui/ClaySurface';
import { ClayText } from '../../components/ui/ClayText';
import { useArrival } from '../../components/ui/useArrival';
import { clayColors } from '../../theme/colors';
import { isHovered, useLayout } from '../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../theme/spacing';
import { fontFamilies } from '../../theme/typography';
import { REPORT_REASONS, reportService, type ReportReason, type ReportTarget } from './reportService';
import { themed } from '../../theme/themed';

type ReportModalProps = {
  onClose: () => void;
  /** Called once the person leaves the confirmation, e.g. to hide the content locally. */
  onReported?: () => void;
  target: ReportTarget | null;
};

const TITLES: Record<ReportTarget['type'], string> = {
  COMMENT: 'Báo cáo bình luận',
  CONVERSATION: 'Báo cáo cuộc trò chuyện',
  POST: 'Báo cáo bài viết',
  USER: 'Báo cáo người dùng',
};

/**
 * Reason picker used for posts, comments, users and conversations: choose one
 * reason, then send. The sheet stays open on a failed send so it can be retried;
 * a sent report turns the sheet into a confirmation, and `onReported` runs when
 * that is dismissed (the content may disappear behind it).
 */
export function ReportModal({ onClose, onReported, target }: ReportModalProps) {
  const insets = useSafeAreaInsets();
  // Desktop web: a centred dialog instead of a bottom sheet.
  const { dialogOverlay, dialogSheet } = useLayout();
  const arrival = useArrival(target !== null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);

  // Every new target starts with no reason chosen.
  useEffect(() => {
    setReason(null);
    setIsSending(false);
    setIsSent(false);
  }, [target]);

  const handleSubmit = async () => {
    if (!target || !reason) {
      return;
    }

    setIsSending(true);

    try {
      await reportService.report(target, reason);
      setIsSent(true);
    } catch {
      showToast('Không gửi được báo cáo. Vui lòng thử lại.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleClose = () => {
    onClose();

    if (isSent) {
      onReported?.();
    }
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={isSending ? undefined : handleClose}
      transparent
      visible={target !== null}
    >
      <Pressable
        accessibilityLabel="Đóng bảng báo cáo"
        accessibilityRole="button"
        disabled={isSending}
        onPress={handleClose}
        style={[styles.overlay, dialogOverlay]}
      >
        <Animated.View style={[styles.sheetWrap, dialogSheet, arrival]}>
          <Pressable
            accessibilityLabel={target ? TITLES[target.type] : undefined}
            onPress={() => {
              // Taps inside the sheet must not dismiss it.
            }}
            style={styles.shrink}
          >
            <ClaySurface
              style={[
                styles.sheet,
                { paddingBottom: insets.bottom + claySpacing.base },
                dialogSheet && styles.sheetDialog,
              ]}
              variant="modal"
            >
              {/* The drag handle belongs to the phone's bottom sheet. */}
              {dialogSheet ? null : (
                <View style={styles.handleWrap}>
                  <View style={styles.handle} />
                </View>
              )}

              {isSent ? (
                <View style={styles.sent}>
                  <View style={styles.sentMark}>
                    <ClayIcon color={clayColors.success} name="Check" size={24} />
                  </View>
                  <ClayText level={2} style={styles.sentTitle} variant="heading">
                    Đã gửi báo cáo
                  </ClayText>
                  <ClayText style={styles.sentText} variant="body">
                    {target?.type === 'CONVERSATION'
                      ? 'Đã gửi báo cáo kèm các tin nhắn. Chúng tôi sẽ xem xét.'
                      : 'Cảm ơn bạn đã báo cáo. Chúng tôi sẽ xem xét nội dung này.'}
                  </ClayText>
                  <View style={styles.submitWrap}>
                    <ClayButton
                      accessibilityLabel="Xong"
                      onPress={handleClose}
                      style={styles.submit}
                      title="Xong"
                      variant="primary"
                    />
                  </View>
                </View>
              ) : (
                <>
                  <ClayText level={2} style={styles.title} variant="heading">
                    {target ? TITLES[target.type] : ''}
                  </ClayText>
                  <ClayText style={styles.subtitle} variant="caption">
                    Chọn lý do phù hợp nhất. Chúng tôi sẽ xem xét báo cáo của bạn.
                  </ClayText>

                  {/* Seven reasons plus the button do not fit a short phone: the list scrolls, the button stays. */}
                  <ScrollView
                    accessibilityRole="radiogroup"
                    contentContainerStyle={styles.list}
                    style={styles.listScroll}
                  >
                    {REPORT_REASONS.map((item) => {
                      const isSelected = item.code === reason;

                      return (
                        <Pressable
                          accessibilityLabel={item.label}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: isSelected, disabled: isSending }}
                          disabled={isSending}
                          key={item.code}
                          onPress={() => setReason(item.code)}
                          style={(state) => [
                            styles.row,
                            (state.pressed || isHovered(state)) && styles.rowHover,
                            isSelected && styles.rowSelected,
                          ]}
                        >
                          <ClayText style={[styles.rowLabel, isSelected && styles.rowLabelSelected]} variant="body">
                            {item.label}
                          </ClayText>
                          <View style={[styles.radio, isSelected && styles.radioSelected]}>
                            {isSelected ? <ClayIcon color={clayColors.onPrimary} name="Check" size={16} /> : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.footer}>
                    <ClayButton
                      accessibilityLabel="Gửi báo cáo"
                      disabled={!reason}
                      loading={isSending}
                      onPress={() => void handleSubmit()}
                      style={styles.submit}
                      title="Gửi báo cáo"
                      variant="primary"
                    />
                  </View>
                </>
              )}
            </ClaySurface>
          </Pressable>
        </Animated.View>
        <ToastHost bottomOffset={24} />
      </Pressable>
    </Modal>
  );
}

const RADIO_SIZE = 24;
const GUTTER = clayDimensions.gutter;

const styles = themed(() => StyleSheet.create({
  footer: {
    paddingHorizontal: GUTTER,
    paddingTop: claySpacing.base,
  },
  handle: {
    backgroundColor: clayColors.border,
    borderRadius: clayRadii.pill,
    height: 4,
    width: 36,
  },
  handleWrap: {
    alignItems: 'center',
    paddingVertical: claySpacing.sm,
  },
  // Reasons are separate selectable rows, not one table: the chosen one is tinted and ringed.
  list: {
    gap: claySpacing.sm,
    paddingHorizontal: GUTTER,
    paddingTop: claySpacing.base,
  },
  listScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  overlay: {
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'flex-end',
  },
  radio: {
    alignItems: 'center',
    borderColor: clayColors.control,
    borderRadius: RADIO_SIZE / 2,
    borderWidth: 1.5,
    height: RADIO_SIZE,
    justifyContent: 'center',
    width: RADIO_SIZE,
  },
  radioSelected: {
    backgroundColor: clayColors.primary,
    borderColor: clayColors.primary,
  },
  row: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 52,
    paddingHorizontal: claySpacing.base,
  },
  rowHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowLabel: {
    flex: 1,
  },
  rowLabelSelected: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  rowSelected: {
    backgroundColor: clayColors.primarySoft,
    borderColor: clayColors.primary,
  },
  sent: {
    alignItems: 'center',
    paddingBottom: claySpacing.xs,
    paddingHorizontal: GUTTER,
    paddingTop: claySpacing.base,
  },
  sentMark: {
    alignItems: 'center',
    backgroundColor: clayColors.successBg,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  sentText: {
    color: clayColors.textSecondary,
    marginBottom: claySpacing.xl,
    marginTop: claySpacing.xs,
    maxWidth: 320,
    textAlign: 'center',
  },
  sentTitle: {
    marginTop: claySpacing.base,
    textAlign: 'center',
  },
  sheet: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    // The reasons scroll inside the sheet, never past the window.
    flexShrink: 1,
  },
  sheetDialog: {
    borderRadius: clayRadii.dialog,
    paddingTop: claySpacing.lg,
  },
  shrink: {
    flexShrink: 1,
  },
  sheetWrap: {
    maxHeight: '92%',
    width: '100%',
  },
  submitWrap: {
    width: '100%',
  },
  submit: {
    width: '100%',
    minHeight: 48,
  },
  subtitle: {
    marginTop: 2,
    paddingHorizontal: GUTTER,
  },
  title: {
    paddingHorizontal: GUTTER,
  },
}));
