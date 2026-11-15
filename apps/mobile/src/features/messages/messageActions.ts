/**
 * Pure helpers for message actions (reactions, recall, previews, search highlight),
 * kept apart from the chat so they can be tested without rendering it.
 */
import type { ReactionType } from '../feed/reactions';
import type { Message, MessageReaction } from './services/messageService';

/** Highest count first, as the API orders them; the sort is stable, so equal counts keep their order. */
const byCount = (reactions: MessageReaction[]) => [...reactions].sort((a, b) => b.count - a.count);

/**
 * The message as it will be once the caller's reaction is set to `type`:
 * choosing the reaction already given removes it, another one replaces it.
 */
export function toggleReaction(message: Message, type: ReactionType): Message {
  const mine = message.myReaction ?? null;
  const next = mine === type ? null : type;
  const counts = new Map((message.reactions ?? []).map((reaction) => [reaction.type, reaction.count]));

  if (mine) {
    counts.set(mine, (counts.get(mine) ?? 1) - 1);
  }

  if (next) {
    counts.set(next, (counts.get(next) ?? 0) + 1);
  }

  return {
    ...message,
    myReaction: next,
    reactions: byCount([...counts].filter(([, count]) => count > 0).map(([t, count]) => ({ count, type: t }))),
  };
}

/** Replace one message of a list; the list is returned unchanged when the message is not in it. */
export function patchMessage(messages: Message[], id: string, patch: (message: Message) => Message): Message[] {
  return messages.some((message) => message.id === id)
    ? messages.map((message) => (message.id === id ? patch(message) : message))
    : messages;
}

/**
 * `message:reaction` carries the new counts but not whose they are: the caller's own
 * reaction stays as known locally, unless its type is no longer among the counts.
 */
export function applyReactionEvent(messages: Message[], id: string, reactions: MessageReaction[]): Message[] {
  return patchMessage(messages, id, (message) => ({
    ...message,
    myReaction: reactions.some((reaction) => reaction.type === message.myReaction) ? message.myReaction : null,
    reactions,
  }));
}

/** `message:recalled`: the text, the image and the reactions are gone for both people. */
export function applyRecall(messages: Message[], id: string): Message[] {
  return patchMessage(messages, id, (message) => ({
    ...message,
    content: null,
    imageUrl: null,
    myReaction: null,
    reactions: [],
    recalled: true,
  }));
}

export function recalledText(isMine: boolean): string {
  return isMine ? 'Bạn đã thu hồi một tin nhắn' : 'Tin nhắn đã được thu hồi';
}

/** One line for the inbox row: the last message, in words when it has no text. */
export function messagePreview(message: Message | null, currentUserId?: string): string {
  if (!message) {
    return '';
  }

  const isMine = message.senderId === currentUserId;

  if (message.recalled) {
    return recalledText(isMine);
  }

  const text = message.content ?? 'Đã gửi một ảnh';

  return isMine ? `Bạn: ${text}` : text;
}

/** `text` cut at every occurrence of `query` (case-insensitive, as the API matches), to highlight them. */
export function splitMatches(text: string, query: string): { match: boolean; text: string }[] {
  const needle = query.trim().toLowerCase();
  const haystack = text.toLowerCase();

  // Lowercasing can change a string's length (rare letters): then positions would not line up.
  if (!needle || haystack.length !== text.length) {
    return [{ match: false, text }];
  }

  const parts: { match: boolean; text: string }[] = [];
  let from = 0;

  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, from)) {
    if (at > from) {
      parts.push({ match: false, text: text.slice(from, at) });
    }

    parts.push({ match: true, text: text.slice(at, at + needle.length) });
    from = at + needle.length;
  }

  if (from < text.length) {
    parts.push({ match: false, text: text.slice(from) });
  }

  return parts;
}
