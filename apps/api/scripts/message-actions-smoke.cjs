// Kiểm tra thao tác trên tin nhắn (2026-11-15): thả / đổi / gỡ cảm xúc, thu hồi, xóa ở phía tôi,
// xóa hội thoại ở phía tôi, tắt thông báo hội thoại, tìm trong hội thoại.
// Script tự chạy một máy chủ Expo giả trên PUSH_PORT; API phải được khởi động với
// EXPO_PUSH_URL=http://localhost:<PUSH_PORT>/push. Tự tạo và xóa người dùng matest_*.
//
//   EXPO_PUSH_URL=http://localhost:3955/push PORT=3100 DATABASE_URL=... corepack pnpm start
//   API=http://localhost:3100/api DIRECT_URL=postgresql://... PUSH_PORT=3955 node scripts/message-actions-smoke.cjs
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const http = require('node:http');
const { Client } = require('pg');
const bcrypt = require('bcrypt');
const { randomUUID } = require('node:crypto');

let io;
try {
  ({ io } = require('socket.io-client'));
} catch {
  // Thư viện client nằm ở app mobile.
  ({ io } = require(path.join(__dirname, '..', '..', 'mobile', 'node_modules', 'socket.io-client')));
}

const BASE = process.env.API ?? 'http://localhost:3000/api';
const PUSH_PORT = Number(process.env.PUSH_PORT ?? 3952);
const PASSWORD = 'Passw0rd!ma';
// PNG 1x1.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let failed = 0;
let passed = 0;

function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + JSON.stringify(detail)?.slice(0, 400)}`);
}

async function call(method, urlPath, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/${urlPath}`, {
    method,
    headers,
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function listen(token, ...names) {
  const socket = io(BASE.replace(/\/api$/, '') + '/notifications', { auth: { token }, transports: ['websocket'] });
  const events = [];
  for (const name of names) socket.on(name, (payload) => events.push({ name, ...payload }));
  return {
    events,
    ready: new Promise((resolve, reject) => { socket.on('connect', () => setTimeout(resolve, 400)); socket.on('connect_error', reject); }),
    close: () => socket.disconnect(),
  };
}

const received = [];
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', () => {
    const messages = JSON.parse(raw || '[]');
    received.push(...messages);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: messages.map(() => ({ status: 'ok', id: randomUUID() })) }));
  });
});

(async () => {
  await new Promise((resolve) => server.listen(PUSH_PORT, resolve));
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  await db.connect();

  try {
    await db.query(`DELETE FROM "User" WHERE username LIKE 'matest\\_%'`);
    const hash = await bcrypt.hash(PASSWORD, 10);
    for (const n of ['a', 'b', 'c']) {
      await db.query(
        `INSERT INTO "User"(id, username, email, "passwordHash", "emailVerifiedAt", "birthDate", "onboardedAt", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4, now(), '1990-01-01', now(), now() - interval '30 days', now())`,
        [randomUUID(), `matest_${n}`, `matest_${n}@example.invalid`, hash],
      );
    }
    const login = async (n) => {
      const r = await call('POST', 'auth/login', null, { email: `matest_${n}@example.invalid`, password: PASSWORD });
      return { token: r.body?.data?.accessToken, id: r.body?.data?.user?.id };
    };
    const a = await login('a');
    const b = await login('b');
    const c = await login('c');
    check('login a, b, c', Boolean(a.token && b.token && c.token), null);
    await call('POST', 'notifications/devices', a.token, { platform: 'android', token: 'ExponentPushToken[matest-a]' });
    const pushesToA = () => received.filter((m) => m.to === 'ExponentPushToken[matest-a]');

    // b và c theo dõi a: a mở hội thoại là ACCEPTED ngay.
    await call('POST', `users/${a.id}/follow`, b.token);
    await call('POST', `users/${a.id}/follow`, c.token);
    let r = await call('POST', 'conversations', a.token, { userId: b.id });
    const conv = r.body?.data?.id;
    check('a opens a conversation with b; view has muted: false', r.body?.data?.status === 'ACCEPTED' && r.body?.data?.muted === false, r);
    const other = (await call('POST', 'conversations', a.token, { userId: c.id })).body?.data?.id;

    const send = async (who, conversationId, content) => (await call('POST', `conversations/${conversationId}/messages`, who.token, { content })).body?.data;
    const messagesOf = async (who, query = '') => (await call('GET', `conversations/${conv}/messages${query}`, who.token)).body?.data ?? [];
    const find = async (who, id) => (await messagesOf(who)).find((m) => m.id === id);
    const listed = async (who) => ((await call('GET', 'conversations', who.token)).body?.data ?? []).find((x) => x.id === conv);
    const m = (id, suffix = '') => `conversations/${conv}/messages/${id}${suffix}`;

    const m1 = await send(a, conv, 'Xin chào Hà Nội');
    const m2 = await send(b, conv, 'Chào bạn');
    const m3 = await send(a, conv, 'Hẹn gặp ở Đà Lạt, giảm 100% nhé');
    const mc = await send(a, other, 'Tin ở hội thoại khác');
    check('new message view: recalled false, reactions [], myReaction null',
      m1?.recalled === false && Array.isArray(m1?.reactions) && m1.reactions.length === 0 && m1.myReaction === null && m1.deleted === false, m1);

    // ── Cảm xúc ──────────────────────────────────────────────────────────
    const aSocket = listen(a.token, 'message:reaction', 'message:recalled', 'message:new');
    const bSocket = listen(b.token, 'message:reaction', 'message:recalled');
    await Promise.all([aSocket.ready, bSocket.ready]);

    r = await call('PUT', m(m1.id, '/reaction'), b.token, { type: 'NOPE' });
    check('unknown reaction type -> 400', r.status === 400, r);
    r = await call('PUT', m(m1.id, '/reaction'), b.token, { type: 'LOVE' });
    check('b reacts LOVE: message view with count and myReaction',
      r.status === 200 && r.body?.data?.id === m1.id && r.body.data.myReaction === 'LOVE' && JSON.stringify(r.body.data.reactions) === '[{"type":"LOVE","count":1}]', r);
    await wait(500);
    const reactionEvent = aSocket.events.find((e) => e.name === 'message:reaction');
    check('peer gets message:reaction { conversationId, messageId, reactions }',
      reactionEvent?.conversationId === conv && reactionEvent.messageId === m1.id && reactionEvent.reactions?.[0]?.count === 1, aSocket.events);
    check('reactor gets message:reaction too', bSocket.events.some((e) => e.name === 'message:reaction' && e.messageId === m1.id), bSocket.events);
    check('message:reaction carries no user id', !JSON.stringify(reactionEvent ?? '').includes(b.id) && !JSON.stringify(reactionEvent ?? '').includes(a.id), reactionEvent);
    let seen = await find(a, m1.id);
    check('peer sees the count, myReaction null', seen?.reactions?.[0]?.count === 1 && seen.myReaction === null, seen);

    await call('PUT', m(m1.id, '/reaction'), a.token, { type: 'LOVE' });
    await call('PUT', m(m3.id, '/reaction'), a.token, { type: 'WOW' });
    r = await call('PUT', m(m1.id, '/reaction'), b.token, { type: 'HAHA' });
    check('b changes to HAHA: one reaction per person', r.body?.data?.myReaction === 'HAHA' && r.body.data.reactions.length === 2 && r.body.data.reactions.every((x) => x.count === 1), r);
    await call('PUT', m(m1.id, '/reaction'), b.token, { type: 'LOVE' });
    seen = await find(a, m1.id);
    check('two people, same type: count 2, myReaction LOVE', JSON.stringify(seen?.reactions) === '[{"type":"LOVE","count":2}]' && seen.myReaction === 'LOVE', seen);
    r = await call('DELETE', m(m1.id, '/reaction'), b.token);
    check('b removes the reaction', r.status === 200 && r.body?.data?.myReaction === null && r.body.data.reactions[0]?.count === 1, r);
    r = await call('DELETE', m(m1.id, '/reaction'), b.token);
    check('removing again is fine', r.status === 200, r);
    seen = await find(b, m1.id);
    check('b sees a\'s reaction left', JSON.stringify(seen?.reactions) === '[{"type":"LOVE","count":1}]' && seen.myReaction === null, seen);
    check('conversation list lastMessage carries reactions', (await listed(a))?.lastMessage?.myReaction === 'WOW', await listed(a));

    // ── Tin của hội thoại khác, người ngoài ──────────────────────────────
    r = await call('PUT', m(mc.id, '/reaction'), a.token, { type: 'LIKE' });
    check('reaction on a message of another conversation -> 404', r.status === 404, r);
    r = await call('POST', m(mc.id, '/recall'), a.token);
    check('recall a message of another conversation -> 404', r.status === 404, r);
    r = await call('DELETE', m(mc.id), a.token);
    check('delete-for-me a message of another conversation -> 404', r.status === 404, r);
    r = await call('PUT', m(m1.id, '/reaction'), c.token, { type: 'LIKE' });
    check('non-member -> 404', r.status === 404, r);
    r = await call('DELETE', `conversations/${conv}`, c.token);
    check('non-member cannot delete the conversation -> 404', r.status === 404, r);

    // ── Tìm kiếm ─────────────────────────────────────────────────────────
    r = await call('GET', `conversations/${conv}/messages?q=${encodeURIComponent('  đà LẠT ')}`, b.token);
    check('search hit, case-insensitive, trimmed, same shape', r.status === 200 && r.body?.data?.length === 1 && r.body.data[0].id === m3.id && r.body.meta?.hasMore === false && r.body.data[0].myReaction === null && r.body.data[0].reactions[0]?.type === 'WOW', r);
    check('search miss', (await messagesOf(a, '?q=khongcotinnao')).length === 0, null);
    seen = await messagesOf(a, `?q=${encodeURIComponent('%')}`);
    check('"%" matches only the message containing it', seen.length === 1 && seen[0].id === m3.id, seen);
    check('"_" is not a wildcard', (await messagesOf(a, '?q=_')).length === 0, null);
    r = await call('GET', `conversations/${conv}/messages?q=`, a.token);
    check('empty q -> 400', r.status === 400, r);
    r = await call('GET', `conversations/${conv}/messages?q=${'x'.repeat(101)}`, a.token);
    check('q over 100 chars -> 400', r.status === 400, r);
    check('search with before= pages', (await messagesOf(a, `?q=ch%C3%A0o&before=${encodeURIComponent(m2.createdAt)}`)).map((x) => x.id).join() === m1.id, null);

    // ── Thu hồi ──────────────────────────────────────────────────────────
    r = await call('POST', m(m1.id, '/recall'), b.token);
    check('non-sender recall -> 403', r.status === 403, r);
    r = await call('POST', m(m1.id, '/recall'), a.token);
    check('sender recalls: recalled true, content null, imageUrl null, deleted false',
      r.status < 300 && r.body?.data?.recalled === true && r.body.data.content === null && r.body.data.imageUrl === null && r.body.data.deleted === false, r);
    await wait(500);
    check('both get message:recalled { conversationId, messageId }',
      [aSocket, bSocket].every((s) => s.events.some((e) => e.name === 'message:recalled' && e.conversationId === conv && e.messageId === m1.id)), [aSocket.events, bSocket.events]);
    seen = await find(b, m1.id);
    check('peer sees it recalled, no content, reactions gone', seen?.recalled === true && seen.content === null && seen.deleted === false && seen.reactions.length === 0, seen);
    r = await call('POST', m(m1.id, '/recall'), a.token);
    check('recall again is idempotent', r.status < 300 && r.body?.data?.recalled === true, r);
    r = await call('PUT', m(m1.id, '/reaction'), b.token, { type: 'LIKE' });
    check('reaction on a recalled message -> 400', r.status === 400, r);
    check('search does not return a recalled message', (await messagesOf(b, `?q=${encodeURIComponent('hà nội')}`)).length === 0, null);

    // Ảnh: thu hồi thì tệp trong kho cũng bị xóa.
    const form = new FormData();
    form.append('image', new Blob([PNG], { type: 'image/png' }), 'a.png');
    r = await call('POST', `conversations/${conv}/messages`, a.token, form);
    const img = r.body?.data;
    check('a sends an image', r.status < 300 && Boolean(img?.imageUrl), r);
    if (img?.imageUrl) {
      const before = (await fetch(img.imageUrl)).status;
      r = await call('POST', m(img.id, '/recall'), a.token);
      const after = (await fetch(img.imageUrl)).status;
      check('recalled image: imageUrl null, file gone from storage', r.body?.data?.imageUrl === null && before === 200 && after !== 200, { before, after, r });
    }
    const lastA = await listed(a);
    const lastB = await listed(b);
    check('recalled last message in the list: recalled, content null, not "deleted"',
      [lastA, lastB].every((x) => x?.lastMessage?.id === img?.id && x.lastMessage.recalled === true && x.lastMessage.content === null && x.lastMessage.deleted === false), [lastA, lastB]);

    // ── Xóa ở phía tôi ───────────────────────────────────────────────────
    r = await call('DELETE', m(m3.id), a.token);
    check('a deletes m3 for themselves -> { id }', r.status === 200 && r.body?.data?.id === m3.id, r);
    check('a no longer gets it', !(await find(a, m3.id)), null);
    check('peer still sees it', (await find(b, m3.id))?.content === m3.content, null);
    check('search does not return a hidden message (peer still finds it)',
      (await messagesOf(a, `?q=${encodeURIComponent('đà lạt')}`)).length === 0 && (await messagesOf(b, `?q=${encodeURIComponent('đà lạt')}`)).length === 1, null);
    r = await call('PUT', m(m3.id, '/reaction'), a.token, { type: 'LIKE' });
    check('a hidden message is 404 for the caller', r.status === 404, r);
    await call('DELETE', m(img.id), a.token);
    check('list lastMessage skips hidden messages for the caller only', (await listed(a))?.lastMessage?.id === m2.id && (await listed(b))?.lastMessage?.id === img.id, await listed(a));

    // ── Tắt thông báo ────────────────────────────────────────────────────
    r = await call('PUT', `conversations/${conv}/mute`, a.token, { muted: 'yes' });
    check('mute needs a boolean -> 400', r.status === 400, r);
    r = await call('PUT', `conversations/${conv}/mute`, a.token, { muted: true });
    check('a mutes -> conversation view, muted true', r.status === 200 && r.body?.data?.id === conv && r.body.data.muted === true, r);
    check('muted is per person', (await listed(a))?.muted === true && (await listed(b))?.muted === false, null);
    await call('POST', `conversations/${conv}/read`, a.token);
    received.length = 0;
    aSocket.events.length = 0;
    const m4 = await send(b, conv, 'Tin khi đang tắt thông báo');
    await wait(800);
    check('muted: no push', pushesToA().length === 0, received);
    check('muted: socket message:new still arrives', aSocket.events.some((e) => e.name === 'message:new' && e.message?.id === m4.id), aSocket.events);
    check('muted: unread still counted', (await listed(a))?.unreadCount === 1, await listed(a));
    r = await call('PUT', `conversations/${conv}/mute`, a.token, { muted: false });
    check('a unmutes', r.body?.data?.muted === false, r);
    await send(b, conv, 'Tin sau khi bật lại');
    await wait(800);
    check('unmuted: push arrives', pushesToA().length === 1 && pushesToA()[0].body === 'Tin sau khi bật lại', received);

    // ── Xóa hội thoại ở phía tôi ─────────────────────────────────────────
    r = await call('DELETE', `conversations/${conv}`, a.token);
    check('a deletes the conversation', r.status === 200, r);
    check('gone from a\'s list', !(await listed(a)), null);
    check('a\'s unread count is 0', (await call('GET', 'conversations/unread-count', a.token)).body?.data?.count === 0, null);
    check('a gets no messages', (await messagesOf(a)).length === 0, null);
    check('peer\'s list and messages intact', Boolean((await listed(b))?.lastMessage) && (await messagesOf(b)).length === 6, await messagesOf(b));
    r = await call('PUT', m(m2.id, '/reaction'), a.token, { type: 'LIKE' });
    check('a cleared message is 404 for the caller', r.status === 404, r);
    check('search finds nothing in cleared messages', (await messagesOf(a, '?q=tin')).length === 0, null);
    await wait(20);
    const m5 = await send(b, conv, 'Tin mới sau khi xóa');
    const back = await listed(a);
    check('a new message brings it back, unread 1', back?.lastMessage?.id === m5.id && back.unreadCount === 1, back);
    seen = await messagesOf(a);
    check('a sees only the new message', seen.length === 1 && seen[0].id === m5.id, seen);
    check('a\'s unread count is 1', (await call('GET', 'conversations/unread-count', a.token)).body?.data?.count === 1, null);
    await call('DELETE', m(m5.id), a.token);
    check('hiding the only visible message removes it from the list and the unread count',
      !(await listed(a)) && (await call('GET', 'conversations/unread-count', a.token)).body?.data?.count === 0, await listed(a));

    aSocket.close();
    bSocket.close();
  } finally {
    await db.query(`DELETE FROM "User" WHERE username LIKE 'matest\\_%'`);
    await db.end();
    server.close();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
