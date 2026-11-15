import {
  applyReactionEvent,
  applyRecall,
  messagePreview,
  splitMatches,
  toggleReaction,
} from '../src/features/messages/messageActions';
import { messageService, type Message } from '../src/features/messages/services/messageService';

const message = (patch: Partial<Message> = {}): Message => ({
  content: 'Chào bạn',
  conversationId: 'c1',
  createdAt: '2026-11-15T09:00:00.000Z',
  id: 'm1',
  imageUrl: null,
  senderId: 'peer',
  ...patch,
});

describe('message reactions', () => {
  it('sets, changes and removes my reaction, keeping the counts of others', () => {
    const start = message({ reactions: [{ count: 2, type: 'HAHA' }] });

    const set = toggleReaction(start, 'LOVE');
    expect(set.myReaction).toBe('LOVE');
    expect(set.reactions).toEqual([
      { count: 2, type: 'HAHA' },
      { count: 1, type: 'LOVE' },
    ]);

    // Another reaction replaces mine: one per person per message.
    const changed = toggleReaction(set, 'HAHA');
    expect(changed.myReaction).toBe('HAHA');
    expect(changed.reactions).toEqual([{ count: 3, type: 'HAHA' }]);

    // The one already given removes it.
    const removed = toggleReaction(changed, 'HAHA');
    expect(removed.myReaction).toBeNull();
    expect(removed.reactions).toEqual([{ count: 2, type: 'HAHA' }]);
  });

  it('applies a socket event without losing my own reaction', () => {
    const list = [message({ myReaction: 'LOVE', reactions: [{ count: 1, type: 'LOVE' }] }), message({ id: 'm2' })];

    const next = applyReactionEvent(list, 'm1', [
      { count: 1, type: 'LOVE' },
      { count: 1, type: 'WOW' },
    ]);
    expect(next[0].myReaction).toBe('LOVE');
    expect(next[0].reactions).toHaveLength(2);
    expect(next[1]).toBe(list[1]);

    // Nobody has my type any more: it cannot still be mine.
    expect(applyReactionEvent(list, 'm1', [])[0].myReaction).toBeNull();
    // A message that is not loaded changes nothing.
    expect(applyReactionEvent(list, 'unknown', [])).toBe(list);
  });
});

describe('recalled messages', () => {
  it('empties the message in place', () => {
    const [recalled] = applyRecall(
      [message({ imageUrl: 'https://example.test/a.jpg', myReaction: 'LIKE', reactions: [{ count: 1, type: 'LIKE' }] })],
      'm1',
    );

    expect(recalled).toMatchObject({ content: null, imageUrl: null, myReaction: null, reactions: [], recalled: true });
  });

  it('words the inbox preview by who recalled', () => {
    expect(messagePreview(message({ content: null, recalled: true, senderId: 'me' }), 'me')).toBe(
      'Bạn đã thu hồi một tin nhắn',
    );
    expect(messagePreview(message({ content: null, recalled: true }), 'me')).toBe('Tin nhắn đã được thu hồi');
    expect(messagePreview(message({ senderId: 'me' }), 'me')).toBe('Bạn: Chào bạn');
    expect(messagePreview(message({ content: null }), 'me')).toBe('Đã gửi một ảnh');
    expect(messagePreview(null, 'me')).toBe('');
  });
});

describe('search highlight', () => {
  it('cuts the text at every match, whatever the case', () => {
    expect(splitMatches('Cà phê không? CÀ PHÊ nhé', 'cà phê')).toEqual([
      { match: true, text: 'Cà phê' },
      { match: false, text: ' không? ' },
      { match: true, text: 'CÀ PHÊ' },
      { match: false, text: ' nhé' },
    ]);
    expect(splitMatches('Chào', 'xyz')).toEqual([{ match: false, text: 'Chào' }]);
    expect(splitMatches('Chào', '  ')).toEqual([{ match: false, text: 'Chào' }]);
  });
});

describe('message actions in mock mode', () => {
  const id = 'mock-conversation-4';

  it('reacts, recalls, searches, mutes, deletes a message and clears the conversation', async () => {
    const { messages } = await messageService.getMessages(id);
    const mine = messages.find((item) => item.senderId === 'user-001');
    const theirs = messages.find((item) => item.senderId !== 'user-001');

    if (!mine || !theirs) {
      throw new Error('mock conversation 4 needs a message from each side');
    }

    expect((await messageService.setReaction(id, theirs.id, 'WOW')).myReaction).toBe('WOW');
    expect((await messageService.setReaction(id, theirs.id, null)).reactions).toEqual([]);

    expect((await messageService.search(id, 'RACE')).messages.map((item) => item.id)).toEqual([messages[2].id]);

    expect(await messageService.recall(id, mine.id)).toMatchObject({ content: null, recalled: true });
    expect((await messageService.setMuted(id, true)).muted).toBe(true);

    await messageService.deleteMessage(id, theirs.id);
    expect((await messageService.getMessages(id)).messages.map((item) => item.id)).not.toContain(theirs.id);

    // Cleared: gone from the inbox, as the API does until a newer message exists.
    await messageService.clearConversation(id);
    expect((await messageService.list()).map((item) => item.id)).not.toContain(id);
  });
});
