import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type DimensionValue,
  type PressableStateCallbackType,
  type TextInputKeyPressEvent,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type ActionSheetOption } from '../../../components/common/ActionSheet';
import { ConfirmModal, type ConfirmModalProps } from '../../../components/common/ConfirmModal';
import { LoadError } from '../../../components/common/LoadError';
import { showToast } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { PressableScale } from '../../../components/ui/PressableScale';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { ApiError } from '../../../services/apiError';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { useReducedMotion } from '../../../theme/motion';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { ReactionBar } from '../../feed/components/ReactionPicker';
import { reactionOf, type ReactionType } from '../../feed/reactions';
import type { PostAuthor } from '../../feed/types';
import { notificationSocket } from '../../notifications/services/notificationSocket';
import { useFadeIn } from '../../notifications/useFadeIn';
import { profileService } from '../../profile/services/profileService';
import { ReportModal } from '../../report/ReportModal';
import { chatOutbox } from '../chatOutbox';
import { isSuspiciousLink, splitLinks, toOpenableUrl } from '../linkSafety';
import { applyReactionEvent, applyRecall, patchMessage, recalledText, toggleReaction } from '../messageActions';
import { placeMessage } from '../messageRuns';
import {
  ANONYMOUS_USER_ID,
  messageService,
  type Conversation,
  type Message,
  type MessageReaction,
  type OutgoingMessage,
} from '../services/messageService';
import { unreadMessages } from '../unreadMessages';
import { ChatPanel } from './ChatPanel';
import { ConversationInfo } from './ConversationInfo';
import { ConversationSearch } from './ConversationSearch';
import { MessageImage } from './MessageImage';
import { PeerAvatar } from './PeerAvatar';
import { themed } from '../../../theme/themed';

type ChatPaneProps = {
  conversationId: string;
  /** The inbox beside the chat (desktop) is out of date: a message was sent or read, a request answered. */
  onChanged?: () => void;
  /** Leave the conversation: the back button, and after it is declined, blocked or closed. */
  onLeave: () => void;
  /** Shown until the server's copy of the conversation arrives. */
  peer: PostAuthor;
};

const MAX_LENGTH = 2000;
// shortcut: opening a search result loads at most this many older pages; beyond that the user scrolls. Upgrade to an "around this message" page if the API gets one.
const JUMP_PAGES = 10;
const HIGHLIGHT_MS = 1_800;

type ConfirmKind = 'block' | 'clear' | 'deleteMessage' | 'recall' | 'reveal';

/** react-native-web adds `focused` to the Pressable state (keyboard focus); false on phones. */
const hasKeyboardFocus = (state: PressableStateCallbackType): boolean =>
  Boolean((state as PressableStateCallbackType & { focused?: boolean }).focused);
/** The other person's avatar beside the last bubble of each of their runs. */
const RUN_AVATAR = 28;

/** Vietnamese text for the codes the API uses to refuse a message. */
const SEND_ERRORS: Record<string, string> = {
  ANONYMOUS_SUSPENDED: 'Bạn đã bị tạm dừng quyền gửi tin ẩn danh.',
  CONTACT_INFO_BLOCKED:
    'Cuộc trò chuyện này không cho gửi đường link, số điện thoại hay số tài khoản ngân hàng.',
  CONVERSATION_CLOSED: 'Cuộc trò chuyện đã đóng.',
  ANONYMOUS_NOT_ACCEPTED: 'Người này không nhận tin nhắn ẩn danh nữa.',
  IMAGES_NOT_ALLOWED: 'Cuộc trò chuyện này chỉ gửi được chữ.',
  MESSAGE_NOT_ALLOWED: 'Người này chỉ nhận tin nhắn từ những người họ theo dõi.',
  REQUEST_LIMIT: 'Hãy chờ người này trả lời trước khi gửi thêm.',
};

/**
 * A one-to-one conversation: live messages, images, "seen", retry on failure.
 * Also carries the safety states: message requests, anonymous conversations,
 * closed conversations, blurred sensitive images and scam warnings.
 * The whole screen on phones; the right pane of the messages page on desktop web.
 */
export function ChatPane({ conversationId, onChanged, onLeave, peer: initialPeer }: ChatPaneProps) {
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const navigation = useAppNavigation();
  const { user } = useAuthSession();
  const isFocused = useIsScreenFocused();
  const currentUserId = user?.id ?? '';

  // Newest first: the list is inverted, so index 0 sits at the bottom. Only what the server has;
  // messages still being sent (or failed) live in chatOutbox so they survive leaving the chat.
  const [messages, setMessages] = useState<Message[]>([]);
  const outboxKey = chatOutbox.key(currentUserId, conversationId);
  const [localMessages, setLocalMessages] = useState(() => chatOutbox.messages(outboxKey));
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState('');
  // The message whose actions are open (held on phones, the "more" button on desktop web).
  const [menuMessage, setMenuMessage] = useState<Message | null>(null);
  const [panel, setPanel] = useState<'info' | 'search' | null>(null);
  const [isReportVisible, setIsReportVisible] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: ConfirmKind; message?: Message } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // A search result being opened: scrolled to once it is in the list, then tinted for a moment.
  const [jumpId, setJumpId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const reducedMotion = useReducedMotion();
  // A link waiting for the user to confirm before it opens.
  const [linkToOpen, setLinkToOpen] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // Sensitive images the user chose to see.
  const [shownImages, setShownImages] = useState<ReadonlySet<string>>(new Set());
  const [isInputFocused, setIsInputFocused] = useState(false);
  const isLoadingMoreRef = useRef(false);

  // The peer from the server wins: after an anonymous sender reveals themselves it changes.
  const peer: PostAuthor = conversation?.peer ?? initialPeer;
  const peerName = peer.displayName?.trim() || peer.username;
  const isAnonymousPeer = peer.id === ANONYMOUS_USER_ID;
  const anonymity = conversation?.anonymous ?? null;
  const isHiddenSender = anonymity?.role === 'SENDER' && !anonymity.revealed;
  const isRequest = conversation?.isRequest ?? false;
  const isWaitingForAnswer = conversation?.status === 'PENDING' && !isRequest;
  const isClosed = conversation?.closed ?? false;
  const canSendImages = conversation?.canSendImages ?? true;

  const load = useCallback(async () => {
    try {
      const page = await messageService.getMessages(conversationId);

      setMessages(page.messages);
      setConversation(page.conversation);
      setHasMore(page.hasMore);
      setPeerReadAt(page.peerReadAt);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [conversationId]);

  const markRead = useCallback(() => {
    messageService
      .markRead(conversationId)
      .then(() => {
        onChanged?.();
        return unreadMessages.refresh();
      })
      .catch(() => undefined);
  }, [conversationId, onChanged]);

  useEffect(() => {
    void load().then(markRead);
  }, [load, markRead]);

  useEffect(() => {
    setLocalMessages(chatOutbox.messages(outboxKey));

    return chatOutbox.subscribe((key, sent) => {
      if (key !== outboxKey) {
        return;
      }

      setLocalMessages(chatOutbox.messages(outboxKey));

      if (sent) {
        setMessages((current) => [sent, ...current.filter((message) => message.id !== sent.id)]);
        onChanged?.();
      }
    });
  }, [onChanged, outboxKey]);

  // Local copies on top until the server's copy arrives (by socket or by the send's answer).
  const shownMessages = useMemo(() => {
    const known = new Set(messages.map((message) => message.id));

    return [...localMessages.filter((message) => !known.has(message.id)), ...messages];
  }, [localMessages, messages]);

  useEffect(() => {
    const index = jumpId ? shownMessages.findIndex((message) => message.id === jumpId) : -1;

    if (index !== -1) {
      listRef.current?.scrollToIndex({ animated: !reducedMotion, index, viewPosition: 0.5 });
      setHighlightId(jumpId);
      setJumpId(null);
    }
  }, [jumpId, reducedMotion, shownMessages]);

  useEffect(() => {
    if (!highlightId) {
      return;
    }

    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);

    return () => clearTimeout(timer);
  }, [highlightId]);

  useEffect(() => {
    const unsubscribers = [
      notificationSocket.on<{ conversation?: Conversation; conversationId: string; message: Message }>(
        'message:new',
        (event) => {
          if (event.conversationId !== conversationId) {
            return;
          }

          // The sender gets its own message back too: replace the local copy.
          setMessages((current) => [
            event.message,
            ...current.filter((message) => message.id !== event.message.id),
          ]);

          // A reply turns a request into a normal conversation.
          if (event.conversation) {
            setConversation(event.conversation);
          }

          if (event.message.senderId !== currentUserId && isFocused) {
            markRead();
          }
        },
      ),
      notificationSocket.on<{ conversationId: string; readAt: string }>('message:read', (event) => {
        if (event.conversationId === conversationId) {
          setPeerReadAt(event.readAt);
        }
      }),
      // No user id in the event (anonymous conversations): my own reaction stays as known here.
      notificationSocket.on<{ conversationId: string; messageId: string; reactions: MessageReaction[] }>(
        'message:reaction',
        (event) => {
          if (event.conversationId === conversationId) {
            setMessages((current) => applyReactionEvent(current, event.messageId, event.reactions));
          }
        },
      ),
      notificationSocket.on<{ conversationId: string; messageId: string }>('message:recalled', (event) => {
        if (event.conversationId === conversationId) {
          setMessages((current) => applyRecall(current, event.messageId));
        }
      }),
      // The anonymous sender revealed themselves: messages now carry their real id.
      notificationSocket.on<{ conversationId: string }>('conversation:updated', (event) => {
        if (event.conversationId === conversationId) {
          void load();
        }
      }),
      notificationSocket.onReconnect(() => void load()),
    ];

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [conversationId, currentUserId, isFocused, load, markRead]);

  const loadOlder = useCallback(async () => {
    const oldest = messages[messages.length - 1];

    if (!hasMore || isLoadingMoreRef.current || !oldest) {
      return;
    }

    isLoadingMoreRef.current = true;

    try {
      const page = await messageService.getMessages(conversationId, oldest.createdAt);

      setMessages((current) => {
        const known = new Set(current.map((message) => message.id));

        return [...current, ...page.messages.filter((message) => !known.has(message.id))];
      });
      setHasMore(page.hasMore);
    } catch {
      // Scrolling up again retries.
    } finally {
      isLoadingMoreRef.current = false;
    }
  }, [conversationId, hasMore, messages]);

  // A search result: close the search, load older pages until the message is there, scroll to it.
  const jumpTo = async (target: Message) => {
    setPanel(null);

    let loaded = messages;
    let more = hasMore;

    isLoadingMoreRef.current = true;

    try {
      for (
        let tries = 0;
        more && tries < JUMP_PAGES && !loaded.some((message) => message.id === target.id);
        tries += 1
      ) {
        const page = await messageService.getMessages(conversationId, loaded[loaded.length - 1]?.createdAt);
        const known = new Set(loaded.map((message) => message.id));
        const older = page.messages.filter((message) => !known.has(message.id));

        loaded = [...loaded, ...older];
        more = page.hasMore && older.length > 0;
      }

      const found = loaded;

      // Merged, not replaced: a message may have arrived while the pages loaded.
      setMessages((current) => {
        const known = new Set(current.map((message) => message.id));

        return [...current, ...found.filter((message) => !known.has(message.id))];
      });
      setHasMore(more);

      if (found.some((message) => message.id === target.id)) {
        setJumpId(target.id);
      } else {
        showToast('Tin nhắn này ở quá xa. Hãy cuộn lên để tìm.', 'error');
      }
    } catch {
      showToast('Không mở được tin nhắn. Vui lòng thử lại.', 'error');
    } finally {
      isLoadingMoreRef.current = false;
    }
  };

  // ── Sending ────────────────────────────────────────────────────────────
  const deliver = useCallback(
    async (outgoing: OutgoingMessage) => {
      try {
        const sent = await messageService.send(conversationId, currentUserId, outgoing);

        chatOutbox.remove(outboxKey, outgoing.clientId, sent);
      } catch (error) {
        const refused = error instanceof ApiError && error.code ? SEND_ERRORS[error.code] : undefined;

        if (refused) {
          // Refused by a rule, not a network failure: retrying would fail again.
          chatOutbox.remove(outboxKey, outgoing.clientId);
          showToast(refused, 'error');

          if (error instanceof ApiError && error.code === 'CONVERSATION_CLOSED') {
            void load();
          }

          return;
        }

        chatOutbox.update(outboxKey, outgoing.clientId, { failed: true, pending: false });

        if (error instanceof ApiError && error.status === 403) {
          showToast('Bạn không thể nhắn tin cho người này.', 'error');
        }
      }
    },
    [conversationId, currentUserId, load, outboxKey],
  );

  const send = useCallback(
    (content: string | undefined, image?: OutgoingMessage['image']) => {
      const outgoing: OutgoingMessage = {
        clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        content,
        image,
      };

      chatOutbox.add(
        outboxKey,
        {
          content: content ?? null,
          conversationId,
          createdAt: new Date().toISOString(),
          id: outgoing.clientId,
          imageUrl: image?.uri ?? null,
          pending: true,
          senderId: currentUserId,
        },
        outgoing,
      );
      void deliver(outgoing);
    },
    [conversationId, currentUserId, deliver, outboxKey],
  );

  const handleSendText = () => {
    const content = text.trim();

    if (content) {
      setText('');
      send(content);
    }
  };

  // Desktop web: Enter sends, Shift+Enter breaks the line. Phones keep the return key as a line break.
  const handleKeyPress = (event: TextInputKeyPressEvent) => {
    // On the web the native event is the browser's KeyboardEvent.
    const key = event.nativeEvent as typeof event.nativeEvent & { isComposing?: boolean; shiftKey?: boolean };

    // While an input method is composing a letter, Enter belongs to it.
    if (key.key === 'Enter' && !key.shiftKey && !key.isComposing) {
      event.preventDefault();
      handleSendText();
    }
  };

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      showToast('Hãy cho phép ứng dụng truy cập thư viện ảnh để gửi ảnh.', 'error');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    const asset = result.canceled ? null : result.assets[0];

    if (asset) {
      send(undefined, { fileName: asset.fileName, mimeType: asset.mimeType, uri: asset.uri });
    }
  };

  const handleRetry = (message: Message) => {
    const outgoing = chatOutbox.outgoing(outboxKey, message.id);

    if (!outgoing) {
      return;
    }

    chatOutbox.update(outboxKey, message.id, { failed: false, pending: true });
    void deliver(outgoing);
  };

  const openLink = (url: string) => {
    Linking.openURL(toOpenableUrl(url)).catch(() => showToast('Không mở được đường link.', 'error'));
  };

  // Links from requests and anonymous chats, and suspicious ones anywhere, open only after a confirm.
  const handlePressLink = (url: string) => {
    if (conversation?.status !== 'ACCEPTED' || anonymity || isSuspiciousLink(url)) {
      setLinkToOpen(url);
    } else {
      openLink(url);
    }
  };

  // ── Requests, anonymity, safety ────────────────────────────────────────
  const runAction = async (action: () => Promise<unknown>, done: string, leave: boolean) => {
    setIsBusy(true);

    try {
      await action();
      showToast(done);
      void unreadMessages.refresh();
      onChanged?.();

      if (leave) {
        onLeave();
      } else {
        await load();
      }
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : 'Không thực hiện được. Vui lòng thử lại.', 'error');
    } finally {
      setIsBusy(false);
      setConfirm(null);
    }
  };

  const handleAccept = () =>
    void runAction(() => messageService.accept(conversationId), 'Đã chấp nhận tin nhắn.', false);

  const handleDecline = () =>
    void runAction(() => messageService.decline(conversationId), 'Đã xoá tin nhắn chờ.', true);

  // Anonymous: close this conversation for good (the hidden sender is not named to you).
  // Otherwise: block the person.
  const handleBlock = () =>
    void runAction(
      () =>
        anonymity?.role === 'RECIPIENT' && !anonymity.revealed
          ? messageService.closeAnonymous(conversationId)
          : profileService.setBlocked(peer.id, true),
      'Đã chặn.',
      true,
    );

  const handleReveal = () =>
    void runAction(() => messageService.reveal(conversationId), 'Người kia đã biết bạn là ai.', false);

  const handleClear = () =>
    void runAction(() => messageService.clearConversation(conversationId), 'Đã xoá cuộc trò chuyện.', true);

  const handleToggleMuted = () => {
    if (!conversation) {
      return;
    }

    const muted = !conversation.muted;

    setConversation({ ...conversation, muted });
    messageService
      .setMuted(conversationId, muted)
      .then(() => {
        showToast(muted ? 'Đã tắt thông báo của cuộc trò chuyện này.' : 'Đã bật lại thông báo.');
        onChanged?.();
      })
      .catch(() => {
        setConversation((current) => (current ? { ...current, muted: !muted } : current));
        showToast('Không đổi được thông báo. Vui lòng thử lại.', 'error');
      });
  };

  // The overview closes first: its rows open a dialog of their own.
  const fromInfo = (action: () => void) => () => {
    setPanel(null);
    action();
  };

  const infoOptions: ActionSheetOption[] = [
    ...(isHiddenSender
      ? [
          {
            icon: 'Mask',
            key: 'reveal',
            label: 'Tiết lộ danh tính',
            onPress: fromInfo(() => setConfirm({ kind: 'reveal' })),
          },
        ]
      : []),
    {
      description: 'Chỉ xoá ở phía bạn',
      destructive: true,
      icon: 'Trash',
      key: 'clear',
      label: 'Xoá cuộc trò chuyện',
      onPress: fromInfo(() => setConfirm({ kind: 'clear' })),
    },
    {
      destructive: true,
      icon: 'Flag',
      key: 'report',
      label: 'Báo cáo cuộc trò chuyện',
      onPress: fromInfo(() => setIsReportVisible(true)),
    },
    ...(anonymity?.role === 'SENDER'
      ? []
      : [
          {
            destructive: true,
            icon: 'Prohibit',
            key: 'block',
            label: 'Chặn',
            onPress: fromInfo(() => setConfirm({ kind: 'block' })),
          },
        ]),
  ];

  // ── Message actions ────────────────────────────────────────────────────
  const patch = (id: string, change: (message: Message) => Message) =>
    setMessages((current) => patchMessage(current, id, change));

  // Shown at once; the server's answer replaces it, a failure puts the old state back.
  const handleReact = (message: Message, type: ReactionType) => {
    const next = toggleReaction(message, type);

    patch(message.id, () => next);
    messageService
      .setReaction(conversationId, message.id, next.myReaction ?? null)
      .then((saved) => patch(message.id, () => saved))
      .catch(() => {
        patch(message.id, () => message);
        showToast('Không bày tỏ được cảm xúc. Vui lòng thử lại.', 'error');
      });
  };

  const handleCopy = (content: string) => {
    Clipboard.setStringAsync(content)
      .then(() => showToast('Đã sao chép tin nhắn.'))
      .catch(() => showToast('Không sao chép được.', 'error'));
  };

  // Recall (for both people) or delete for me, after the confirm.
  const handleMessageAction = async () => {
    const target = confirm?.message;

    if (!target) {
      return;
    }

    setIsBusy(true);

    try {
      if (confirm.kind === 'recall') {
        const saved = await messageService.recall(conversationId, target.id);

        patch(target.id, () => saved);
        showToast('Đã thu hồi tin nhắn.');
      } else {
        await messageService.deleteMessage(conversationId, target.id);
        setMessages((current) => current.filter((message) => message.id !== target.id));
        showToast('Đã xoá tin nhắn ở phía bạn.');
      }

      onChanged?.();
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : 'Không thực hiện được. Vui lòng thử lại.', 'error');
    } finally {
      setIsBusy(false);
      setConfirm(null);
    }
  };

  const canReact = (message: Message) =>
    !message.pending && !message.failed && !message.recalled && !isClosed;

  const messageOptions = (message: Message): ActionSheetOption[] => {
    const isMine = message.senderId === currentUserId;
    const content = message.content;
    const copy: ActionSheetOption[] =
      content && !message.recalled
        ? [{ icon: 'Copy', key: 'copy', label: 'Sao chép', onPress: () => handleCopy(content) }]
        : [];

    if (message.failed) {
      return [
        { icon: 'PaperPlaneTilt', key: 'retry', label: 'Gửi lại', onPress: () => handleRetry(message) },
        ...copy,
        {
          destructive: true,
          icon: 'Trash',
          key: 'discard',
          label: 'Xoá tin chưa gửi',
          onPress: () => chatOutbox.remove(outboxKey, message.id),
        },
      ];
    }

    // Still on its way: the server does not know it yet.
    if (message.pending) {
      return copy;
    }

    return [
      ...copy,
      ...(isMine && !message.recalled
        ? [
            {
              icon: 'ArrowCounterClockwise',
              key: 'recall',
              label: 'Thu hồi',
              onPress: () => setConfirm({ kind: 'recall', message }),
            },
          ]
        : []),
      {
        destructive: true,
        icon: 'Trash',
        key: 'deleteMessage',
        label: 'Xoá ở phía bạn',
        onPress: () => setConfirm({ kind: 'deleteMessage', message }),
      },
      ...(isMine || message.recalled
        ? []
        : [
            {
              destructive: true,
              icon: 'Flag',
              key: 'report',
              label: 'Báo cáo cuộc trò chuyện',
              onPress: () => setIsReportVisible(true),
            },
          ]),
    ];
  };

  // ── Rendering ──────────────────────────────────────────────────────────
  // "Seen" belongs under the newest message of mine that the other person has read.
  const lastOwn = shownMessages.find(
    (message) => message.senderId === currentUserId && !message.failed && !message.recalled,
  );
  const press = isDesktop ? 'Nhấn' : 'Chạm';

  const renderItem = ({ index, item }: { index: number; item: Message }) => {
    const isMine = item.senderId === currentUserId;
    const place = placeMessage(item, shownMessages[index + 1], shownMessages[index - 1]);
    const parts = item.content ? splitLinks(item.content) : [];
    const hasLinks = parts.some((part) => part.url);
    const hasSuspiciousLink = !isMine && parts.some((part) => part.url && isSuspiciousLink(part.url));
    const textStyle = isMine ? styles.textMine : styles.textTheirs;
    const isBlurred = Boolean(item.sensitive) && !isMine && !shownImages.has(item.id);
    const status =
      item.id !== lastOwn?.id
        ? null
        : item.pending
          ? 'Đang gửi…'
          : peerReadAt && peerReadAt >= item.createdAt
            ? 'Đã xem'
            : 'Đã gửi';

    // The side facing the speaker is drawn tight inside a run; the last bubble ends in a small tail.
    const sideTop = place.startsRun ? BUBBLE_RADIUS : BUBBLE_JOIN;
    const sideBottom = place.endsRun ? BUBBLE_TAIL : BUBBLE_JOIN;
    const corners: ViewStyle = isMine
      ? { borderBottomRightRadius: sideBottom, borderTopRightRadius: sideTop }
      : { borderBottomLeftRadius: sideBottom, borderTopLeftRadius: sideTop };

    // A picture still being sent has nothing to act on.
    const hasMenu = !item.pending || Boolean(item.content);
    const openMenu = () => setMenuMessage(item);
    // Desktop web has the "more" button instead: a held mouse button there selects text.
    const onLongPress = hasMenu && !isDesktop ? openMenu : undefined;

    const body = (
      <Pressable
        accessibilityActions={hasMenu ? [{ label: 'Mở lựa chọn', name: 'longpress' }] : undefined}
        accessibilityHint={onLongPress && !item.failed ? 'Chạm giữ để mở lựa chọn' : undefined}
        accessibilityLabel={
          item.failed
            ? 'Tin nhắn chưa gửi được. Chạm để gửi lại'
            : item.recalled
              ? recalledText(isMine)
              : `${isMine ? 'Bạn' : peerName}: ${item.content ?? 'ảnh'}`
        }
        accessibilityRole={item.failed ? 'button' : 'text'}
        // With links inside, the screen reader must reach each link on its own.
        accessible={Boolean(item.failed) || !hasLinks}
        delayLongPress={350}
        // Only a failed message is a button; the others are not a stop for the Tab key.
        focusable={Boolean(item.failed)}
        onAccessibilityAction={openMenu}
        onLongPress={onLongPress}
        onPress={item.failed ? () => handleRetry(item) : undefined}
        style={(state) => [
          styles.stack,
          isMine ? styles.stackMine : styles.stackTheirs,
          item.pending && styles.pending,
          !item.failed && webPlainCursor,
          // The finger is felt at once, before the hold opens the actions.
          state.pressed && (onLongPress || item.failed) && styles.pressed,
        ]}
      >
        {item.recalled ? (
          <View style={[styles.bubble, styles.bubbleRecalled, corners]}>
            <ClayText style={styles.textRecalled} variant="body">
              {recalledText(isMine)}
            </ClayText>
          </View>
        ) : null}
        {item.imageUrl ? (
          <MessageImage
            blurred={isBlurred}
            messageId={item.id}
            onLongPress={onLongPress}
            onReveal={() => setShownImages((current) => new Set(current).add(item.id))}
            press={press}
            uri={item.imageUrl}
          />
        ) : null}
        {item.content ? (
          <View
            style={[
              styles.bubble,
              isMine ? styles.bubbleMine : styles.bubbleTheirs,
              corners,
              item.failed && styles.bubbleFailed,
            ]}
          >
            <ClayText style={textStyle} variant="body">
              {parts.map((part, partIndex) =>
                part.url ? (
                  <ClayText
                    accessibilityHint="Mở đường link"
                    accessibilityRole="link"
                    key={partIndex}
                    onPress={() => handlePressLink(part.url ?? '')}
                    style={[textStyle, styles.link]}
                    variant="body"
                  >
                    {part.text}
                  </ClayText>
                ) : (
                  part.text
                ),
              )}
            </ClayText>
          </View>
        ) : null}
      </Pressable>
    );

    const more =
      isDesktop && hasMenu ? (
        <Pressable
          accessibilityLabel="Lựa chọn cho tin nhắn"
          accessibilityRole="button"
          onPress={openMenu}
          style={(state) => [
            styles.more,
            (hoveredId === item.id || isHovered(state) || hasKeyboardFocus(state)) && styles.moreShown,
            isHovered(state) && styles.headerButtonHover,
          ]}
        >
          <ClayIcon color={clayColors.textSecondary} name="DotsThree" size={20} />
        </Pressable>
      ) : null;

    const extras = (
      <>
        {item.reactions?.length ? (
          <View style={[styles.chips, isMine && styles.chipsMine]}>
            {item.reactions.map((reaction) => {
              const info = reactionOf(reaction.type);
              const isChosen = reaction.type === item.myReaction;

              return info ? (
                <Pressable
                  accessibilityHint={isChosen ? 'Bỏ cảm xúc của bạn' : 'Chọn cảm xúc này'}
                  accessibilityLabel={`${info.label}: ${reaction.count}${isChosen ? ', có bạn' : ''}`}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isClosed, selected: isChosen }}
                  disabled={isClosed}
                  // The chip is small; the touch area around it is not (48 high for Android).
                  hitSlop={{ bottom: 10, left: 2, right: 2, top: 10 }}
                  key={reaction.type}
                  onPress={() => handleReact(item, reaction.type)}
                  style={(state) => [
                    styles.chip,
                    isChosen && styles.chipMine,
                    (state.pressed || isHovered(state)) && !isChosen && styles.headerButtonHover,
                    state.pressed && isChosen && styles.pressed,
                    isClosed && styles.pending,
                  ]}
                >
                  <ClayText style={styles.chipEmoji} variant="meta">
                    {info.emoji}
                  </ClayText>
                  <ClayText style={[styles.chipCount, isChosen && styles.chipCountMine]} variant="meta">
                    {reaction.count}
                  </ClayText>
                </Pressable>
              ) : null;
            })}
          </View>
        ) : null}
        {isMine && item.sensitive ? (
          <ClayText style={styles.status} variant="meta">
            Ảnh này được làm mờ với người nhận
          </ClayText>
        ) : null}
        {!isMine && item.warning ? (
          <View style={styles.warning}>
            <ClayIcon color={clayColors.warningInk} name="TriangleWarning" size={16} />
            <View style={styles.warningBody}>
              <ClayText style={styles.warningText} variant="caption">
                Tin nhắn có dấu hiệu lừa đảo. Đừng chuyển tiền hay gửi mã OTP.
              </ClayText>
              <Pressable
                accessibilityLabel="Báo cáo cuộc trò chuyện"
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setIsReportVisible(true)}
              >
                <ClayText style={styles.warningAction} variant="caption">
                  Báo cáo
                </ClayText>
              </Pressable>
            </View>
          </View>
        ) : null}
        {hasSuspiciousLink ? (
          <View style={styles.warning}>
            <ClayIcon color={clayColors.warningInk} name="TriangleWarning" size={16} />
            <View style={styles.warningBody}>
              <ClayText style={styles.warningText} variant="caption">
                Đường link có dấu hiệu đáng ngờ. Đừng nhập mật khẩu, mã OTP hay thông tin ngân hàng.
              </ClayText>
            </View>
          </View>
        ) : null}
        {item.failed ? (
          <ClayText style={[styles.status, styles.statusFailed]} variant="meta">
            Không gửi được. Chạm vào tin nhắn để thử lại.
          </ClayText>
        ) : status ? (
          <ClayText style={styles.status} variant="meta">
            {status}
          </ClayText>
        ) : null}
      </>
    );

    return (
      <View style={[place.startsRun && styles.runStart, item.id === highlightId && styles.highlighted]}>
        {place.time ? (
          <ClayText style={styles.timeLabel} variant="meta">
            {place.day ? `${place.day} · ${place.time}` : place.time}
          </ClayText>
        ) : null}
        {item.storyId ? (
          <View style={[styles.storyLabel, isMine ? styles.rowMine : styles.rowTheirs]}>
            <ClayIcon color={clayColors.caption} name="Reply" size={16} />
            <ClayText style={styles.storyLabelText} variant="meta">
              {isMine ? 'Bạn đã trả lời story' : 'Đã trả lời story của bạn'}
            </ClayText>
          </View>
        ) : null}
        <View
          onPointerEnter={isDesktop ? () => setHoveredId(item.id) : undefined}
          onPointerLeave={
            isDesktop ? () => setHoveredId((current) => (current === item.id ? null : current)) : undefined
          }
          style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}
        >
          {isMine ? (
            <View style={[styles.column, isDesktop && styles.columnDesktop]}>
              <View style={styles.mineLine}>
                {more}
                {body}
              </View>
              {extras}
            </View>
          ) : (
            <View style={[styles.column, isDesktop && styles.columnDesktop]}>
              <View style={styles.theirsLine}>
                {/* The avatar sits by the last bubble of a run; the others keep its width free. */}
                <View style={styles.avatarSlot}>
                  {place.endsRun ? <PeerAvatar peer={peer} size={RUN_AVATAR} /> : null}
                </View>
                {body}
                {more}
              </View>
              <View style={styles.theirsExtras}>{extras}</View>
            </View>
          )}
        </View>
      </View>
    );
  };

  // What each confirm asks, and what it runs.
  const confirmCopy: Record<
    ConfirmKind,
    Pick<ConfirmModalProps, 'confirmLabel' | 'destructive' | 'icon' | 'message' | 'onConfirm' | 'title'>
  > = {
    block: {
      confirmLabel: 'Chặn',
      destructive: true,
      icon: 'Prohibit',
      message:
        anonymity?.role === 'RECIPIENT' && !anonymity.revealed
          ? 'Người này sẽ không nhắn ẩn danh cho bạn được nữa. Bạn vẫn không biết họ là ai.'
          : `${peerName} sẽ không nhắn tin và không thấy nội dung của bạn được nữa.`,
      onConfirm: handleBlock,
      title: 'Chặn người này?',
    },
    clear: {
      confirmLabel: 'Xoá',
      destructive: true,
      icon: 'Trash',
      message:
        'Cuộc trò chuyện chỉ bị xoá ở phía bạn, người kia vẫn thấy mọi tin nhắn. Khi có tin mới, cuộc trò chuyện hiện lại và chỉ có các tin mới. Không thể hoàn tác.',
      onConfirm: handleClear,
      title: 'Xoá cuộc trò chuyện?',
    },
    deleteMessage: {
      confirmLabel: 'Xoá',
      destructive: true,
      icon: 'Trash',
      message: 'Tin nhắn chỉ bị xoá ở phía bạn, người kia vẫn thấy nó. Không thể hoàn tác.',
      onConfirm: () => void handleMessageAction(),
      title: 'Xoá ở phía bạn?',
    },
    recall: {
      confirmLabel: 'Thu hồi',
      destructive: true,
      icon: 'ArrowCounterClockwise',
      message: 'Mọi người trong cuộc trò chuyện sẽ thấy bạn đã thu hồi tin nhắn.',
      onConfirm: () => void handleMessageAction(),
      title: 'Thu hồi tin nhắn?',
    },
    reveal: {
      confirmLabel: 'Tiết lộ',
      icon: 'Mask',
      message:
        'Người nhận sẽ thấy tên và ảnh đại diện của bạn trong cuộc trò chuyện này. Không thể ẩn danh lại.',
      onConfirm: handleReveal,
      title: 'Tiết lộ danh tính?',
    },
  };

  const canSend = text.trim().length > 0;

  // One notice above the composer, most important first. `warning` asks for care, `info` explains.
  const notice: { text: string; tone: 'info' | 'warning' } | null = isClosed
    ? null
    : anonymity?.role === 'RECIPIENT' && !anonymity.revealed
      ? {
          text: 'Tin nhắn ẩn danh: bạn không biết người này là ai. Đừng chuyển tiền, gửi mã OTP hay thông tin cá nhân.',
          tone: 'warning',
        }
      : isHiddenSender
        ? {
            text: 'Bạn đang nhắn ẩn danh: người nhận không biết bạn là ai, cho tới khi bạn tự tiết lộ. Chỉ gửi được chữ.',
            tone: 'info',
          }
        : isWaitingForAnswer
          ? {
              text: 'Tin nhắn chờ: người này chưa chấp nhận. Bạn gửi được tối đa 3 tin, chỉ chữ, và không biết họ đã xem chưa.',
              tone: 'info',
            }
          : null;

  // The send button pops once when there is something to send.
  const sendScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (canSend && !reducedMotion) {
      sendScale.setValue(0.85);
      Animated.spring(sendScale, { friction: 5, tension: 160, toValue: 1, useNativeDriver: true }).start();
    }
  }, [canSend, reducedMotion, sendScale]);

  const listOpacity = useFadeIn(!isLoading);

  // Phones grow the field by themselves; the web's textarea does not, so it is sized to its text (up to maxHeight).
  const inputRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    const node = inputRef.current as unknown as { scrollHeight: number; style: { height: string } } | null;

    if (Platform.OS === 'web' && node) {
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight + 2}px`;
    }
  }, [text]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + claySpacing.sm }]}>
        {isDesktop ? null : (
          <PressableScale
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onLeave}
            style={styles.headerButton}
          >
            <ClayIcon color={clayColors.text} name="CaretLeft" size={24} />
          </PressableScale>
        )}
        <Pressable
          accessibilityHint="Mở thông tin cuộc trò chuyện"
          accessibilityLabel={`${peerName}${conversation?.muted ? ', đã tắt thông báo' : ''}`}
          accessibilityRole="button"
          disabled={!conversation}
          onPress={() => setPanel('info')}
          style={(state) => [
            styles.headerPeer,
            isDesktop && styles.headerPeerDesktop,
            isHovered(state) && styles.headerPeerHover,
          ]}
        >
          <PeerAvatar peer={peer} size={40} />
          <View style={styles.headerText}>
            <View style={styles.headerNameLine}>
              <ClayText level={1} numberOfLines={1} style={styles.headerName} variant="heading">
                {peerName}
              </ClayText>
              {conversation?.muted ? <ClayIcon color={clayColors.caption} name="BellSlash" size={16} /> : null}
            </View>
            <ClayText numberOfLines={1} style={styles.headerUsername} variant="meta">
              {isAnonymousPeer ? 'Danh tính được ẩn' : `@${peer.username}`}
            </ClayText>
          </View>
        </Pressable>
        {conversation ? (
          <PressableScale
            accessibilityLabel="Thông tin cuộc trò chuyện"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setPanel('info')}
            style={(state) => [styles.headerButton, isHovered(state) && styles.headerButtonHover]}
          >
            <ClayIcon color={clayColors.text} name="Info" size={24} />
          </PressableScale>
        ) : null}
      </View>

      {isLoading ? (
        <ChatSkeleton />
      ) : loadFailed && shownMessages.length === 0 ? (
        <View style={styles.fill}>
          <LoadError onRetry={load} />
        </View>
      ) : (
        <Animated.View style={[styles.fill, { opacity: listOpacity }]}>
          <FlatList
            data={shownMessages}
            initialNumToRender={20}
            windowSize={11}
            contentContainerStyle={styles.listContent}
            inverted
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.id}
            // Inverted list: this sits at the visual centre when there is nothing yet.
            ListEmptyComponent={
              <View style={styles.empty}>
                <PeerAvatar peer={peer} size={64} />
                <ClayText level={2} style={styles.emptyName} variant="heading">
                  {peerName}
                </ClayText>
                <ClayText style={styles.emptyText} variant="body">
                  {isHiddenSender
                    ? 'Gửi tin đầu tiên. Người nhận sẽ thấy bạn là "Người ẩn danh".'
                    : 'Hãy gửi lời chào để bắt đầu cuộc trò chuyện.'}
                </ClayText>
              </View>
            }
            onEndReached={loadOlder}
            onEndReachedThreshold={0.3}
            // The target is not measured yet: go near it, then again once its rows exist.
            onScrollToIndexFailed={({ averageItemLength, index }) => {
              listRef.current?.scrollToOffset({ animated: false, offset: averageItemLength * index });
              setTimeout(
                () => listRef.current?.scrollToIndex({ animated: !reducedMotion, index, viewPosition: 0.5 }),
                120,
              );
            }}
            ref={listRef}
            renderItem={renderItem}
            style={styles.fill}
          />
        </Animated.View>
      )}

      {isRequest && !isClosed ? (
        <View style={styles.requestBar}>
          <View style={styles.requestHead}>
            <View style={styles.requestBadge}>
              <ClayIcon color={clayColors.primaryInk} name={isAnonymousPeer ? 'Mask' : 'Inbox'} size={20} />
            </View>
            <View style={styles.requestCopy}>
              <ClayText style={styles.requestTitle} variant="heading">
                {isAnonymousPeer ? 'Một người ẩn danh muốn nhắn tin' : `${peerName} muốn nhắn tin với bạn`}
              </ClayText>
              <ClayText style={styles.requestText} variant="caption">
                {isAnonymousPeer
                  ? 'Trả lời hoặc chấp nhận thì cuộc trò chuyện chuyển vào hộp thư chính.'
                  : 'Họ không biết bạn đã xem tin cho tới khi bạn trả lời hoặc chấp nhận.'}
              </ClayText>
            </View>
          </View>
          <View style={styles.requestActions}>
            <ClayButton
              accessibilityLabel="Báo cáo cuộc trò chuyện"
              disabled={isBusy}
              onPress={() => setIsReportVisible(true)}
              title="Báo cáo"
              variant="destructive"
            />
            <ClayButton
              accessibilityLabel="Xoá tin nhắn chờ"
              disabled={isBusy}
              onPress={handleDecline}
              title="Xoá"
              variant="secondary"
            />
            <ClayButton
              accessibilityLabel="Chấp nhận tin nhắn"
              disabled={isBusy}
              onPress={handleAccept}
              style={styles.fill}
              title="Chấp nhận"
              variant="primary"
            />
          </View>
        </View>
      ) : null}

      {notice ? (
        <View style={[styles.notice, notice.tone === 'warning' ? styles.noticeWarning : styles.noticeInfo]}>
          <ClayIcon
            color={notice.tone === 'warning' ? clayColors.warningInk : clayColors.accentInk}
            name={notice.tone === 'warning' ? 'TriangleWarning' : anonymity ? 'Mask' : 'ShieldWarning'}
            size={16}
          />
          <ClayText
            style={[styles.noticeText, { color: notice.tone === 'warning' ? clayColors.warningInk : clayColors.accentInk }]}
            variant="caption"
          >
            {notice.text}
          </ClayText>
        </View>
      ) : null}

      {isClosed ? (
        <View style={[styles.closed, { paddingBottom: Math.max(insets.bottom, claySpacing.md) }]}>
          <ClayIcon color={clayColors.textSecondary} name="LockKey" size={16} />
          <ClayText style={styles.closedText} variant="caption">
            Cuộc trò chuyện đã đóng. Không ai gửi thêm tin được nữa.
          </ClayText>
        </View>
      ) : (
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, claySpacing.sm) }]}>
          {canSendImages ? (
            <PressableScale
              accessibilityLabel="Gửi ảnh"
              accessibilityRole="button"
              hitSlop={6}
              onPress={handlePickImage}
              style={(state) => [styles.composerButton, isHovered(state) && styles.headerButtonHover]}
            >
              <ClayIcon color={clayColors.textSecondary} name="Image" size={24} />
            </PressableScale>
          ) : null}
          <TextInput
            accessibilityLabel="Nội dung tin nhắn"
            // Desktop web: opening a conversation puts the cursor in the composer.
            autoFocus={isDesktop}
            maxLength={MAX_LENGTH}
            multiline
            ref={inputRef}
            {...webOneRow}
            onBlur={() => setIsInputFocused(false)}
            onChangeText={setText}
            onFocus={() => setIsInputFocused(true)}
            onKeyPress={isDesktop ? handleKeyPress : undefined}
            placeholder={isHiddenSender ? 'Nhắn ẩn danh…' : 'Nhắn tin…'}
            placeholderTextColor={clayColors.caption}
            style={[styles.input, isInputFocused && styles.inputFocused, webNoFocusBox]}
            value={text}
          />
          <Animated.View style={{ transform: [{ scale: sendScale }] }}>
            <Pressable
              accessibilityLabel="Gửi tin nhắn"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              hitSlop={6}
              onPress={handleSendText}
              style={(state) => [
                styles.sendButton,
                !canSend && styles.sendButtonDisabled,
                canSend && (state.pressed || isHovered(state)) && styles.sendButtonActive,
              ]}
            >
              <ClayIcon
                color={canSend ? clayColors.onPrimary : clayColors.caption}
                name="ArrowUp"
                size={20}
                weight="bold"
              />
            </Pressable>
          </Animated.View>
        </View>
      )}

      <ActionSheet
        header={
          menuMessage && canReact(menuMessage) ? (
            <ReactionBar
              onSelect={(type) => {
                setMenuMessage(null);
                handleReact(menuMessage, type);
              }}
              selected={menuMessage.myReaction}
              style={styles.reactionBar}
            />
          ) : undefined
        }
        onClose={() => setMenuMessage(null)}
        options={menuMessage ? messageOptions(menuMessage) : []}
        title="Tin nhắn"
        visible={menuMessage !== null}
      />
      <ChatPanel
        onClose={() => setPanel(null)}
        tall={panel === 'search'}
        title={panel === 'search' ? 'Tìm trong cuộc trò chuyện' : 'Thông tin cuộc trò chuyện'}
        visible={panel !== null}
      >
        {panel === 'search' ? (
          <ConversationSearch
            conversationId={conversationId}
            currentUserId={currentUserId}
            onPick={(message) => void jumpTo(message)}
            peerName={peerName}
          />
        ) : (
          <ConversationInfo
            muted={conversation?.muted ?? false}
            onOpenProfile={
              isAnonymousPeer
                ? undefined
                : () => {
                    setPanel(null);
                    navigation.openProfile(peer.id);
                  }
            }
            onSearch={() => setPanel('search')}
            onToggleMuted={handleToggleMuted}
            options={infoOptions}
            peer={peer}
          />
        )}
      </ChatPanel>
      <ReportModal
        onClose={() => setIsReportVisible(false)}
        onReported={() => {
          // Reporting an anonymous conversation closes it; leave and let the inbox refresh.
          if (anonymity?.role === 'RECIPIENT') {
            onLeave();
          }
        }}
        target={isReportVisible ? { id: conversationId, type: 'CONVERSATION' } : null}
      />
      <ConfirmModal
        {...confirmCopy[confirm?.kind ?? 'block']}
        isBusy={isBusy}
        onCancel={() => setConfirm(null)}
        visible={confirm !== null}
      />
      <ConfirmModal
        confirmLabel="Mở link"
        icon="LinkSimple"
        message={`${linkToOpen ?? ''}\n\n${
          linkToOpen && isSuspiciousLink(linkToOpen)
            ? 'Đường link có dấu hiệu đáng ngờ.'
            : 'Đường link này đến từ tin nhắn chờ hoặc tin nhắn ẩn danh.'
        } Đừng nhập mật khẩu, mã OTP hay thông tin ngân hàng ở trang mở ra.`}
        onCancel={() => setLinkToOpen(null)}
        onConfirm={() => {
          if (linkToOpen) {
            openLink(linkToOpen);
          }

          setLinkToOpen(null);
        }}
        title="Mở đường link?"
        visible={linkToOpen !== null}
      />
    </KeyboardAvoidingView>
  );
}

/** Loading, in the shape of a conversation: bubbles of both sides in a few lengths. */
const SKELETON_BUBBLES: { mine: boolean; width: DimensionValue }[] = [
  { mine: false, width: '52%' },
  { mine: false, width: '36%' },
  { mine: true, width: '44%' },
  { mine: false, width: '60%' },
  { mine: true, width: '30%' },
  { mine: true, width: '48%' },
];

function ChatSkeleton() {
  return (
    <View accessibilityLabel="Đang tải tin nhắn" style={styles.skeleton}>
      {SKELETON_BUBBLES.map((bubble, index) => (
        <View key={index} style={[styles.skeletonRow, bubble.mine ? styles.rowMine : styles.rowTheirs]}>
          <Skeleton height={40} radius={BUBBLE_RADIUS} width={bubble.width} />
        </View>
      ))}
    </View>
  );
}

/** Bubble corners: soft; the side facing the speaker is tight inside a run and ends in a small tail. */
const BUBBLE_RADIUS = clayRadii.dialog;
const BUBBLE_JOIN = 6;
const BUBBLE_TAIL = 4;

// react-native-web draws a multiline field two rows high unless told otherwise.
const webOneRow = Platform.OS === 'web' ? ({ rows: 1 } as object) : null;
const webNoFocusBox = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;
// A bubble can be held but is not a button: no hand cursor over it.
const webPlainCursor: ViewStyle | null = Platform.OS === 'web' ? { cursor: 'auto' } : null;

const styles = themed(() => StyleSheet.create({
  avatarSlot: {
    height: RUN_AVATAR,
    width: RUN_AVATAR,
  },
  bubble: {
    borderRadius: BUBBLE_RADIUS,
    paddingHorizontal: claySpacing.base,
    paddingVertical: claySpacing.sm + 2,
  },
  bubbleFailed: {
    borderColor: clayColors.error,
    borderWidth: 1,
  },
  // Mine in the brand hue with white ink: the colour says whose words these are.
  bubbleMine: {
    backgroundColor: clayColors.primary,
  },
  // A recalled message keeps its place as an outline with quiet words.
  bubbleRecalled: {
    borderColor: clayColors.border,
    borderWidth: 1,
  },
  bubbleTheirs: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderWidth: 1,
  },
  // Reactions under a bubble: emoji and count; the one that includes mine takes the brand's tint.
  chip: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.xs,
    height: 28,
    justifyContent: 'center',
    minWidth: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.sm,
  },
  chipCount: {
    ...tabularNums,
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.semiBold,
  },
  chipCountMine: {
    color: clayColors.primaryInk,
  },
  chipEmoji: {
    fontSize: 14,
    lineHeight: 18,
  },
  chipMine: {
    backgroundColor: clayColors.primarySoft,
    borderColor: clayColors.primary,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: claySpacing.sm,
    marginTop: claySpacing.xs,
  },
  chipsMine: {
    justifyContent: 'flex-end',
  },
  closed: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderTopColor: clayColors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    justifyContent: 'center',
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.md,
  },
  closedText: {
    color: clayColors.textSecondary,
  },
  // One column per message: at most 82% of the width.
  column: {
    flexShrink: 1,
    maxWidth: '82%',
  },
  // Desktop web: the pane is wide, a bubble is not.
  columnDesktop: {
    maxWidth: 520,
  },
  composer: {
    alignItems: 'flex-end',
    backgroundColor: clayColors.surface,
    borderTopColor: clayColors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    paddingHorizontal: claySpacing.sm,
    paddingTop: claySpacing.sm,
  },
  composerButton: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: claySpacing.xl,
    paddingVertical: claySpacing.xxl,
    // The list is inverted, so its content is flipped back for reading.
    transform: [{ scaleY: -1 }],
  },
  emptyName: {
    marginTop: claySpacing.md,
  },
  emptyText: {
    color: clayColors.textSecondary,
    marginTop: claySpacing.xs,
    maxWidth: 320,
    textAlign: 'center',
  },
  fill: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderBottomColor: clayColors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingBottom: claySpacing.sm,
    paddingHorizontal: claySpacing.sm,
  },
  headerButton: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  headerButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  headerName: {
    flexShrink: 1,
    fontFamily: fontFamilies.bold,
  },
  headerNameLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs,
  },
  headerPeer: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flex: 1,
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: clayDimensions.minTouchTarget,
  },
  // Desktop web has no back button: the avatar starts at the pane's padding.
  headerPeerDesktop: {
    paddingHorizontal: claySpacing.sm,
  },
  headerPeerHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  headerText: {
    flex: 1,
  },
  headerUsername: {
    color: clayColors.caption,
  },
  // The message a search result opened, tinted for a moment.
  highlighted: {
    backgroundColor: clayColors.primarySoft,
  },
  input: {
    backgroundColor: clayColors.surfaceWell,
    borderColor: 'transparent',
    borderRadius: clayDimensions.minTouchTarget / 2,
    borderWidth: 1,
    color: clayColors.text,
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 120,
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.base,
    paddingVertical: 11,
  },
  inputFocused: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.primary,
  },
  // Underlined in the bubble's own ink, so a link is a link on any bubble colour.
  link: {
    textDecorationLine: 'underline',
  },
  listContent: {
    paddingVertical: claySpacing.base,
  },
  mineLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs,
    justifyContent: 'flex-end',
  },
  // Desktop web: the "more" button beside a bubble, seen while the mouse is on the row or the keyboard on it.
  more: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: 32,
    justifyContent: 'center',
    opacity: 0,
    width: 32,
  },
  moreShown: {
    opacity: 1,
  },
  notice: {
    alignItems: 'flex-start',
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  noticeInfo: {
    backgroundColor: clayColors.accentSoft,
    borderTopColor: clayColors.accentSoft,
  },
  noticeText: {
    flex: 1,
  },
  noticeWarning: {
    backgroundColor: clayColors.warningBg,
    borderTopColor: clayColors.warningBorder,
  },
  pending: {
    opacity: 0.6,
  },
  // The feed's reaction bar, laid in the sheet instead of floating over a button.
  reactionBar: {
    alignSelf: 'center',
    marginVertical: claySpacing.sm,
    position: 'relative',
  },
  pressed: {
    opacity: 0.8,
  },
  requestActions: {
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  // The decision: the brand's palest tint over the composer's place, one clear main action.
  requestBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderRadius: clayRadii.pill,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  requestBar: {
    backgroundColor: clayColors.primarySoft,
    borderTopColor: clayColors.primaryTrack,
    borderTopWidth: 1,
    gap: claySpacing.base,
    padding: clayDimensions.gutter,
  },
  requestCopy: {
    flex: 1,
  },
  requestHead: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  requestText: {
    color: clayColors.primaryInk,
    marginTop: 2,
  },
  requestTitle: {
    color: clayColors.primaryInk,
  },
  row: {
    flexDirection: 'row',
    marginTop: 2,
    paddingHorizontal: clayDimensions.gutter,
  },
  rowMine: {
    justifyContent: 'flex-end',
  },
  rowTheirs: {
    justifyContent: 'flex-start',
  },
  // A new run starts with a little more air than the 2px between its bubbles.
  runStart: {
    marginTop: claySpacing.sm,
  },
  sendButton: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  sendButtonActive: {
    backgroundColor: clayColors.primaryPressed,
  },
  sendButtonDisabled: {
    backgroundColor: clayColors.surfaceWell,
  },
  skeleton: {
    flex: 1,
    gap: claySpacing.sm,
    justifyContent: 'flex-end',
    paddingBottom: claySpacing.base,
  },
  skeletonRow: {
    flexDirection: 'row',
    paddingHorizontal: clayDimensions.gutter,
  },
  stack: {
    flexShrink: 1,
    gap: 2,
  },
  stackMine: {
    alignItems: 'flex-end',
  },
  stackTheirs: {
    alignItems: 'flex-start',
  },
  status: {
    ...tabularNums,
    alignSelf: 'flex-end',
    color: clayColors.caption,
    marginTop: claySpacing.xs,
  },
  statusFailed: {
    color: clayColors.errorInk,
  },
  storyLabel: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs,
    marginTop: claySpacing.xs,
    paddingHorizontal: clayDimensions.gutter,
  },
  storyLabelText: {
    color: clayColors.caption,
  },
  textMine: {
    color: clayColors.onPrimary,
  },
  textRecalled: {
    color: clayColors.caption,
    fontStyle: 'italic',
  },
  textTheirs: {
    color: clayColors.text,
  },
  theirsExtras: {
    marginLeft: RUN_AVATAR + claySpacing.sm,
  },
  theirsLine: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  timeLabel: {
    ...tabularNums,
    alignSelf: 'center',
    color: clayColors.caption,
    marginBottom: claySpacing.xs,
    marginTop: claySpacing.base,
  },
  // The scam warning: the warning pale pair, attached to the message it is about.
  warning: {
    alignItems: 'flex-start',
    alignSelf: 'flex-start',
    backgroundColor: clayColors.warningBg,
    borderColor: clayColors.warningBorder,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    marginTop: claySpacing.xs,
    paddingHorizontal: claySpacing.md,
    paddingVertical: claySpacing.sm,
  },
  warningAction: {
    color: clayColors.warningInk,
    fontFamily: fontFamilies.semiBold,
    textDecorationLine: 'underline',
  },
  warningBody: {
    flexShrink: 1,
    gap: claySpacing.xs,
  },
  warningText: {
    color: clayColors.warningInk,
  },
}));

