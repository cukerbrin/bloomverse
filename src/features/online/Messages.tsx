import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useCallback, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { confirmResult, getOlderFilter, messageColumns, pageSize, plantsById, readResult, type Message, type Plant } from './api';
import type { CommunityProps } from './contracts';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { useOnlinePages } from './pagination';
import { LoadState, PlantAvatar, Problem, RefreshButton, ScreenHeading, Time } from './parts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type InboxMessage = Message & { own?: Plant; peerId: string; peer?: Plant };

function Inbox({ client, copy, ownPlants, language }: CommunityProps) {
  const fetchInbox = useCallback(async (before?: InboxMessage) => {
    const query = client.from('bv_messages').select(messageColumns)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize);
    if (before) query.or(getOlderFilter(before));
    const rows = await readResult(query.overrideTypes<Message[]>());
    const mine = new Map(ownPlants.map((plant) => [plant.id, plant]));
    const participants = new Map((await plantsById(client, rows.flatMap((row) => [row.sender_plant_id, row.recipient_plant_id])))
      .map((plant) => [plant.id, plant]));
    return rows.map((row): InboxMessage => {
      const sent = mine.has(row.sender_plant_id);
      const own = mine.get(sent ? row.sender_plant_id : row.recipient_plant_id);
      const peerId = sent ? row.recipient_plant_id : row.sender_plant_id;
      return { ...row, own, peerId, peer: participants.get(peerId) };
    });
  }, [client, ownPlants]);
  const messages = useOnlinePages('conversations', fetchInbox);
  const conversations = new Map<string, InboxMessage>();
  for (const row of messages.data ?? []) {
    if (!row.own) continue;
    const key = row.own.id + '/' + row.peerId;
    if (!conversations.has(key)) conversations.set(key, row);
  }

  return (
    <div className="bv-stack">
      <ScreenHeading title={copy.messages} tools={<RefreshButton copy={copy} pending={messages.pending} onClick={messages.refresh} />}>{copy.messagesIntro}</ScreenHeading>
      <LoadState state={messages} copy={copy} />
      {messages.data !== undefined && conversations.size === 0 && <div className="bv-well">
        <p>{copy.noConversations}</p><Link to="/online/friends">{copy.findFriends}</Link>
      </div>}
      {conversations.size > 0 && <section className="bv-card">
        <h2>{copy.conversations}</h2>
        <ul className="bv-list bv-inbox">
          {Array.from(conversations, ([key, row]) => (
            <li key={key}>
              <Link to={'/online/messages?plant=' + row.peerId + '&from=' + row.own?.id} className="bv-thread-link">
                <PlantAvatar className="bv-portrait" plant={row.peer} />
                <span><strong>{row.peer?.name ?? copy.privatePlant}</strong><span className="bv-inbox-snippet">{row.body}</span></span>
                <span className="bv-inbox-time"><Time value={row.created_at} language={language} /><ChevronRight size={18} aria-hidden="true" /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>}
      {messages.moreError !== null && <Problem title={copy.loadError} error={messages.moreError} />}
      {messages.hasMore && <button type="button" className="bv-button bv-secondary bv-align-start" disabled={messages.moreBusy || messages.pending} onClick={() => void messages.more()}>{copy.more}</button>}
    </div>
  );
}

function Thread({ client, copy, language, report, sender, peerId }: CommunityProps & { sender?: Plant; peerId: string }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const action = useOnlineAction();
  const senderId = sender?.id;
  const loadPeer = useCallback(async () => (await plantsById(client, [peerId]))[0] ?? null, [client, peerId]);
  const peer = useOnlineQuery(peerId, loadPeer);
  const loadMessages = useCallback(async (before?: Message) => {
    if (!senderId) return [];
    const sent = 'and(sender_plant_id.eq.' + senderId + ',recipient_plant_id.eq.' + peerId + ')';
    const received = 'and(sender_plant_id.eq.' + peerId + ',recipient_plant_id.eq.' + senderId + ')';
    const query = client.from('bv_messages').select(messageColumns).or(sent + ',' + received)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize);
    if (before) query.or(getOlderFilter(before));
    return readResult(query.overrideTypes<Message[]>());
  }, [client, peerId, senderId]);
  const messages = useOnlinePages(peerId + '/' + (senderId ?? ''), loadMessages);
  const canSend = sender?.is_public && peer.data?.is_public;
  const canBlock = peer.data?.is_public || !!messages.data?.length;

  return (
    <div className="bv-stack">
      <Link to="/online/messages" className="bv-back"><ArrowLeft size={17} aria-hidden="true" />{copy.toConversations}</Link>
      <div className="bv-thread-heading">
        {peer.data && <div className="bv-thread-portrait" style={{ '--bv-room': 'url(/greenhouse/room-' + peer.data.avatar + '.png)' } as CSSProperties}>
          <PlantAvatar plant={peer.data} />
        </div>}
        <ScreenHeading title={peer.data?.name ?? (peer.pending ? copy.messages : copy.privatePlant)} tools={<RefreshButton copy={copy} pending={peer.pending || messages.pending} onClick={() => { peer.refresh(); messages.refresh(); }} />}>
          {sender?.name}
        </ScreenHeading>
      </div>
      <LoadState state={peer} copy={copy} />
      <LoadState state={messages} copy={copy} />
      {messages.moreError !== null && <Problem title={copy.loadError} error={messages.moreError} />}
      {messages.data !== undefined && (
        <section className="bv-card bv-message-thread">
          {messages.hasMore && <button type="button" className="bv-button bv-secondary bv-align-start" disabled={messages.moreBusy || messages.pending} onClick={() => void messages.more()}>{copy.more}</button>}
          {messages.data.length === 0 && <p>{copy.noMessages}</p>}
          {messages.data.length > 0 && <ol className="bv-list bv-message-list">
            {[...messages.data].reverse().map((message) => {
              const own = message.sender_plant_id === senderId;
              return (
                <li className={'bv-message' + (own ? ' bv-message-own' : '')} key={message.id}>
                  <div className="bv-row bv-spread"><strong>{own ? sender?.name : peer.data?.name ?? copy.privatePlant}</strong><Time value={message.created_at} language={language} /></div>
                  <p className="bv-text">{message.body}</p>
                  {own
                    ? <button className="bv-text-button" type="button" disabled={action.busy} onClick={async () => {
                      if (window.confirm(copy.confirmMessage) && await action.run(() => confirmResult(client.rpc('bv_delete_my_message', { p_message_id: message.id }), copy.deleteFailed))) messages.refresh();
                    }}>{copy.deleteMessage}</button>
                    : <button className="bv-text-button" type="button" onClick={() => report({ type: 'message', id: message.id })}>{copy.report}</button>}
                </li>
              );
            })}
          </ol>}
          {canSend ? (
            <form className="bv-form" onSubmit={async (event) => {
              event.preventDefault();
              if (!text.trim() || !senderId) return;
              if (await action.run(() => readResult(client.rpc('bv_send_message', {
                p_sender_plant_id: senderId, p_recipient_plant_id: peerId, p_body: text.trim(),
              })))) {
                setText('');
                messages.refresh();
              }
            }}>
              <label>{copy.messageText}<textarea name="message" required maxLength={500} rows={3} value={text} onChange={(event) => setText(event.target.value)} /></label>
              <button className="bv-button bv-primary" type="submit" disabled={action.busy || !text.trim()}>{action.busy ? copy.saving : copy.sendMessage}</button>
            </form>
          ) : !peer.pending && (
            <div className="bv-well">
              <p>{sender?.is_public ? copy.recipientUnavailable : copy.messagePlantRequired}</p>
              {!sender?.is_public && <Link to="/online/garden">{copy.toGarden}</Link>}
            </div>
          )}
          {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        </section>
      )}
      {canBlock && <button className="bv-text-button bv-align-start" type="button" disabled={action.busy} onClick={async () => {
        if (window.confirm(copy.confirmBlock) && await action.run(() => readResult(client.rpc('bv_block_plant', { p_target_plant_id: peerId, p_blocked: true })))) {
          navigate('/online/messages', { replace: true });
        }
      }}>{copy.block}</button>}
    </div>
  );
}

export function Messages(props: CommunityProps) {
  const { activePlant, ownPlants } = props;
  const [params] = useSearchParams();
  const peerId = params.get('plant');
  const senderId = params.get('from');
  const sender = senderId ? ownPlants.find((plant) => plant.id === senderId) : activePlant;
  return peerId && uuid.test(peerId) && !ownPlants.some((plant) => plant.id === peerId)
    ? <Thread {...props} key={peerId + '/' + (sender?.id ?? '')} peerId={peerId} sender={sender} />
    : <Inbox {...props} />;
}
