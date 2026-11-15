import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '../../../components/common/EmptyState';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import type { PostAuthor } from '../../feed/types';
import type { Conversation } from '../services/messageService';
import { ChatPane } from './ChatPane';
import { ConversationList } from './ConversationList';
import { themed } from '../../../theme/themed';

export type OpenChat = { conversationId: string; peer: PostAuthor };

type MessagesViewProps = {
  /** The Chat route: the conversation to open. */
  chat?: OpenChat;
  /** The NewMessage route: its people list, in the chat's place. */
  picker?: ReactNode;
};

/**
 * What the three message routes show. On phones each route is one screen: the
 * inbox (Messages tab), a chat (Chat) or the people list (NewMessage). On
 * desktop web every route is the same page: the inbox on the left, and on the
 * right the open chat, the people list, or an invitation to pick one. Choosing
 * a conversation there swaps the right pane without leaving the page.
 */
export function MessagesView({ chat: routeChat, picker }: MessagesViewProps) {
  const { isDesktop } = useLayout();
  const navigation = useAppNavigation();
  const [chat, setChat] = useState<OpenChat | null>(routeChat ?? null);
  const [reloadKey, setReloadKey] = useState(0);
  const routeChatId = routeChat?.conversationId;

  // A notification can point the Chat route at another conversation while it is open.
  useEffect(() => {
    setChat(routeChat ?? null);
    // The id says which conversation it is; the params object is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeChatId]);

  const reloadList = useCallback(() => setReloadKey((key) => key + 1), []);

  const handleSelect = (conversation: Conversation) => {
    const next = { conversationId: conversation.id, peer: conversation.peer };

    if (!isDesktop) {
      navigation.open('Chat', next);
    } else if (picker) {
      // The people list has done its job: the chat takes its place in the stack.
      navigation.replace('Chat', next);
    } else {
      setChat(next);
    }
  };

  const openNewMessage = () => navigation.open('NewMessage');
  const showList = isDesktop || (!routeChat && !picker);

  return (
    <View style={isDesktop ? styles.panes : styles.fill}>
      {showList ? (
        <ConversationList
          onNew={openNewMessage}
          onSelect={handleSelect}
          reloadKey={reloadKey}
          selectedId={isDesktop && !picker ? chat?.conversationId : undefined}
        />
      ) : null}
      {/* On phones the inbox is a screen of its own, so the right side is drawn only when it is the route. */}
      {!isDesktop && showList ? null : (
        <View style={styles.fill}>
          {picker ??
            (chat ? (
              <ChatPane
                conversationId={chat.conversationId}
                // A new conversation starts clean: no draft, messages or peer of the previous one.
                key={chat.conversationId}
                onChanged={isDesktop ? reloadList : undefined}
                onLeave={isDesktop ? () => setChat(null) : navigation.back}
                peer={chat.peer}
              />
            ) : (
              <View style={styles.idle}>
                <EmptyState
                  action={{ label: 'Tin nhắn mới', onPress: openNewMessage }}
                  icon="ChatCircle"
                  text="Chọn một cuộc trò chuyện ở bên trái, hoặc bắt đầu một cuộc trò chuyện mới."
                  title="Tin nhắn của bạn"
                />
              </View>
            ))}
        </View>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  fill: {
    flex: 1,
  },
  idle: {
    backgroundColor: clayColors.canvas,
    flex: 1,
    justifyContent: 'center',
  },
  panes: {
    backgroundColor: clayColors.canvas,
    flex: 1,
    flexDirection: 'row',
  },
}));
