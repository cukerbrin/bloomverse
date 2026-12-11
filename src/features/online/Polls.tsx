import { BarChart3 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { confirmResult, readResult } from './api';
import type { CommunityProps } from './contracts';
import { gameCopy } from './gameCopy';
import { useOnlineAction, useOnlineQuery } from './hooks';
import { LoadState, Problem, Time } from './parts';

type Poll = {
  id: string;
  question: string;
  closes_at: string;
  closed: boolean;
  has_voted: boolean;
  can_vote: boolean;
  options: { id: string; text: string; votes: number | null }[];
  total_votes: number | null;
};

type PollProps = Pick<CommunityProps, 'client' | 'copy' | 'language'>;

function getRequestId(request: { current: { key: string; id: string } | undefined }, key: string) {
  if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
  return request.current.id;
}

export function PollComposer({ client, copy, language, plantId, published }: PollProps & {
  plantId: string; published: () => void;
}) {
  const game = gameCopy[language];
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [duration, setDuration] = useState('24h');
  const [agrees, setAgrees] = useState(false);
  const request = useRef<{ key: string; id: string } | undefined>(undefined);
  const action = useOnlineAction();
  const choices = options.map((option) => option.trim());
  const hasEmpty = choices.some((option) => !option);

  return (
    <form className="bv-form" onSubmit={async (event) => {
      event.preventDefault();
      if (!agrees || hasEmpty || !question.trim()) return;
      const body = { p_plant_id: plantId, p_question: question.trim(), p_options: choices, p_duration: duration };
      if (await action.run(() => readResult(client.rpc('bv_create_poll', { ...body, p_request_id: getRequestId(request, JSON.stringify(body)) })))) {
        request.current = undefined;
        published();
        setQuestion('');
        setOptions(['', '']);
        setAgrees(false);
      }
    }}>
      <label>{game.pollQuestion}<input type="text" value={question} maxLength={160} required onChange={(event) => setQuestion(event.target.value)} /></label>
      {options.map((option, index) => <label key={index}>{game.pollOption} {index + 1}
        <input type="text" value={option} maxLength={80} required onChange={(event) => {
          const value = event.target.value;
          setOptions((current) => current.map((item, at) => at === index ? value : item));
        }} />
      </label>)}
      <div className="bv-row">
        {options.length < 4 && <button type="button" className="bv-button bv-secondary" onClick={() => setOptions((old) => [...old, ''])}>{game.addOption}</button>}
        {options.length > 2 && <button type="button" className="bv-text-button" onClick={() => setOptions((old) => old.slice(0, -1))}>{game.removeOption}</button>}
      </div>
      <label>{game.pollDuration}<select value={duration} onChange={(event) => setDuration(event.target.value)}>
        <option value="24h">{game.oneDay}</option><option value="3d">{game.threeDays}</option><option value="7d">{game.sevenDays}</option>
      </select></label>
      <label className="bv-check"><input type="checkbox" checked={agrees} required onChange={(event) => setAgrees(event.target.checked)} />{copy.postConsent}</label>
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      <button type="submit" className="bv-button bv-primary" disabled={!agrees || hasEmpty || !question.trim() || action.busy}>{action.busy ? copy.saving : game.publishPoll}</button>
    </form>
  );
}

export function PollView({ client, copy, language, postId }: PollProps & { postId: string }) {
  const game = gameCopy[language];
  const request = useRef<{ key: string; id: string } | undefined>(undefined);
  const action = useOnlineAction();
  const [selected, setSelected] = useState('');
  const load = useCallback(async () => {
    const response = await client.rpc('bv_poll_for_post', { p_post_id: postId });
    if (response.error) throw response.error;
    return response.data as Poll | null;
  }, [client, postId]);
  const query = useOnlineQuery(postId, load);
  const poll = query.data;

  return (
    <section className="bv-poll">
      <LoadState state={query} copy={copy} />
      {poll && <>
        <div className="bv-section-title"><BarChart3 size={22} aria-hidden="true" /><h3 className="bv-text">{poll.question}</h3></div>
        <p>{poll.closed ? game.pollClosed : game.pollCloses + ' · '} {!poll.closed && <Time value={poll.closes_at} language={language} />}</p>
        <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!selected || !poll.can_vote) return;
          const pRequestId = getRequestId(request, poll.id + '/' + selected);
          if (await action.run(() => confirmResult(client.rpc('bv_vote_poll', { p_poll_id: poll.id, p_option_id: selected, p_request_id: pRequestId }), copy.serverError))) {
            request.current = undefined;
            setSelected('');
            query.refresh();
          }
        }}>
          <ul className="bv-list">
            {poll.options.map((option) => (
              <li className="bv-poll-option" key={option.id}>
                {poll.can_vote ? <label className="bv-check"><input type="radio" name={'poll-' + poll.id} value={option.id} checked={selected === option.id} onChange={() => setSelected(option.id)} />{option.text}</label>
                  : <span>{option.text}</span>}
                {option.votes !== null && <strong>{option.votes}</strong>}
              </li>
            ))}
          </ul>
          {poll.can_vote && <button type="submit" className="bv-button bv-primary" disabled={!selected || action.busy || query.pending}>{game.vote}</button>}
          {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        </form>
        {poll.total_votes !== null && <p>{game.votes} · {poll.total_votes}</p>}
        {poll.has_voted && <p className="bv-success" role="status">{game.voteSaved}</p>}
      </>}
    </section>
  );
}
