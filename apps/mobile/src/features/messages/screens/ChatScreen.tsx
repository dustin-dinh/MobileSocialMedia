import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { MainStackParamList } from '../../../navigation/types';
import { MessagesView } from '../components/MessagesView';

type ChatScreenProps = NativeStackScreenProps<MainStackParamList, 'Chat'>;

/**
 * The Chat route: a one-to-one conversation (see ChatPane). On desktop web it
 * opens beside the inbox, like every message route.
 */
export function ChatScreen({ route }: ChatScreenProps) {
  return <MessagesView chat={route.params} />;
}
