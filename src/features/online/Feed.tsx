import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { commentColumns, confirmResult, followColumns, getOlderFilter, pageSize, plantsById, postColumns, readResult, type Comment, type Follow, type Plant, type Post } from './api';
import type { CommunityProps } from './contracts';
import { gameCopy } from './gameCopy';
import { HeartAction } from './GameSocial';
import { useOnlineAction } from './hooks';
import { useOnlinePages } from './pagination';
import { LoadState, PlantAvatar, Problem, PublicPlantHint, RefreshButton, ScreenHeading, Time } from './parts';
import { PollComposer, PollView } from './Polls';

type WithAuthor<T> = T & { author?: Plant };

function ComposePost({ client, copy, language, activePlant, published }: CommunityProps & { published: () => void }) {
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [poll, setPoll] = useState(false);
  const action = useOnlineAction();
  const game = gameCopy[language];
  if (!activePlant?.is_public) return <PublicPlantHint copy={copy} hasPlant={!!activePlant} />;
  return (
    <section className="bv-card">
      <div className="bv-row bv-spread">
        <div className="bv-section-title"><h2>{poll ? game.newPoll : copy.writePost}</h2><span>{activePlant.name}</span></div>
        <button type="button" className="bv-button bv-secondary" aria-pressed={poll} disabled={action.busy} onClick={() => setPoll((value) => !value)}>{poll ? copy.writePost : game.newPoll}</button>
      </div>
      {poll ? <PollComposer client={client} copy={copy} language={language} plantId={activePlant.id} published={() => { setPoll(false); published(); }} /> : <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        if (!consent || !text.trim()) return;
        if (await action.run(() => readResult(client.rpc('bv_publish_post', { p_plant_id: activePlant.id, p_body: text.trim() })))) {
          setText('');
          setConsent(false);
          published();
        }
      }}>
        <label>{copy.postText}<textarea name="body" required maxLength={500} rows={3} value={text} onChange={(event) => setText(event.target.value)} /></label>
        <label className="bv-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required />{copy.postConsent}</label>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        <button type="submit" className="bv-button bv-primary" disabled={action.busy || !text.trim() || !consent}>{action.busy ? copy.saving : copy.publish}</button>
      </form>}
    </section>
  );
}

function Comments({ post, client, copy, language, activePlant, ownPlants, report }: CommunityProps & { post: Post }) {
  const load = useCallback(async (before?: WithAuthor<Comment>) => {
    const query = client.from('bv_comments').select(commentColumns).eq('post_id', post.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize);
    if (before) query.or(getOlderFilter(before));
    const rows = await readResult(query.overrideTypes<Comment[]>());
    const authors = new Map((await plantsById(client, rows.map((row) => row.plant_id))).map((plant) => [plant.id, plant]));
    return rows.map((row): WithAuthor<Comment> => ({ ...row, author: authors.get(row.plant_id) }));
  }, [client, post.id]);
  const comments = useOnlinePages(post.id, load);
  const [text, setText] = useState('');
  const action = useOnlineAction();

  return (
    <div className="bv-comments">
      <LoadState state={comments} copy={copy} />
      {comments.data?.length === 0 && <p>{copy.noComments}</p>}
      {!!comments.data?.length && <ul className="bv-list">
        {comments.data.map((comment) => (
          <li key={comment.id} className="bv-comment">
            <div className="bv-row bv-spread"><strong>{comment.author?.name ?? copy.privatePlant}</strong><Time value={comment.created_at} language={language} /></div>
            <p className="bv-text">{comment.body}</p>
            {ownPlants.some((plant) => plant.id === comment.plant_id)
              ? <button className="bv-text-button" type="button" disabled={action.busy} onClick={async () => {
                if (window.confirm(copy.confirmComment) && await action.run(() => confirmResult(client.rpc('bv_delete_my_comment', { p_comment_id: comment.id }), copy.deleteFailed))) comments.refresh();
              }}>{copy.deleteComment}</button>
              : <button className="bv-text-button" type="button" onClick={() => report({ type: 'comment', id: comment.id })}>{copy.report}</button>}
          </li>
        ))}
      </ul>}
      {comments.moreError !== null && <Problem title={copy.loadError} error={comments.moreError} />}
      {comments.hasMore && <button type="button" className="bv-button bv-secondary" disabled={comments.moreBusy || comments.pending} onClick={() => void comments.more()}>{copy.more}</button>}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      {activePlant?.is_public && (
        <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!text.trim()) return;
          if (await action.run(() => readResult(client.rpc('bv_add_comment', { p_post_id: post.id, p_plant_id: activePlant.id, p_body: text.trim() })))) {
            setText('');
            comments.refresh();
          }
        }}>
          <label>{copy.commentText}<textarea required maxLength={300} rows={2} value={text} onChange={(event) => setText(event.target.value)} /></label>
          <button className="bv-button bv-primary" type="submit" disabled={action.busy || !text.trim()}>{copy.addComment}</button>
        </form>
      )}
    </div>
  );
}

function PostCard({ post, changed, ...community }: CommunityProps & { post: WithAuthor<Post>; changed: () => void }) {
  const { client, copy, language, ownPlants, activePlant, report } = community;
  const [openComments, setOpenComments] = useState(false);
  const action = useOnlineAction();
  const own = ownPlants.some((plant) => plant.id === post.plant_id);
  return (
    <article className="bv-card bv-post">
      <div className="bv-person">
        <PlantAvatar plant={post.author} className="bv-portrait" />
        <div><h2>{post.author ? <Link to={'/online/profile/' + post.plant_id}>{post.author.name}</Link> : copy.privatePlant}</h2><Time value={post.created_at} language={language} /></div>
      </div>
      {post.has_poll ? <PollView client={client} copy={copy} language={language} postId={post.id} /> : <p className="bv-text bv-post-text">{post.body}</p>}
      <div className="bv-row">
        <button className="bv-button bv-secondary" type="button" aria-expanded={openComments} aria-controls={'post-comments-' + post.id} onClick={() => setOpenComments(!openComments)}>{copy.comments}</button>
        {own
          ? <button className="bv-text-button" type="button" disabled={action.busy} onClick={async () => {
            if (window.confirm(copy.confirmPost) && await action.run(() => confirmResult(client.rpc('bv_delete_my_post', { p_post_id: post.id }), copy.deleteFailed))) changed();
          }}>{copy.deletePost}</button>
          : <>
            {post.author?.is_public && <HeartAction client={client} copy={copy} language={language} sender={activePlant} target={post.plant_id} />}
            {post.author?.is_public && <Link className="bv-text-button" to={'/online/messages?plant=' + post.plant_id}>{copy.writeMessage}</Link>}
            <button className="bv-text-button" type="button" onClick={() => report({ type: 'post', id: post.id })}>{copy.report}</button>
          </>}
      </div>
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
      <div id={'post-comments-' + post.id} hidden={!openComments}>{openComments && <Comments {...community} post={post} />}</div>
    </article>
  );
}

export function Feed(props: CommunityProps) {
  const { client, copy, activePlant } = props;
  const [view, setView] = useState<'discover' | 'following'>('discover');
  const activeId = activePlant?.id;
  const load = useCallback(async (before?: WithAuthor<Post>) => {
    let followed: string[] | undefined;
    if (view === 'following') {
      if (!activeId) return [];
      const follows = await readResult(client.from('bv_follows').select(followColumns).eq('from_plant_id', activeId).overrideTypes<Follow[]>());
      followed = follows.map((follow) => follow.to_plant_id);
      if (!followed.length) return [];
    }
    const query = client.from('bv_posts').select(postColumns).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize);
    if (followed) query.in('plant_id', followed);
    if (before) query.or(getOlderFilter(before));
    const rows = await readResult(query.overrideTypes<Post[]>());
    const authors = new Map((await plantsById(client, rows.map((row) => row.plant_id))).map((plant) => [plant.id, plant]));
    return rows.map((row): WithAuthor<Post> => ({ ...row, author: authors.get(row.plant_id) }));
  }, [activeId, client, view]);
  const posts = useOnlinePages(view + (view === 'following' ? activeId : ''), load);

  return (
    <div className="bv-stack">
      <ScreenHeading title={copy.feed} tools={<RefreshButton copy={copy} pending={posts.pending} onClick={posts.refresh} />}>{copy.feedIntro}</ScreenHeading>
      <ComposePost key={activeId} {...props} published={() => { setView('discover'); posts.refresh(); }} />
      <div className="bv-segment" role="group" aria-label={copy.feed}>
        <button type="button" aria-pressed={view === 'discover'} onClick={() => setView('discover')}>{copy.discoverPosts}</button>
        <button type="button" aria-pressed={view === 'following'} onClick={() => setView('following')}>{copy.followingPosts}</button>
      </div>
      <LoadState state={posts} copy={copy} />
      {posts.data?.length === 0 && <p className="bv-well">{view === 'discover' ? copy.noPosts : copy.noFollowedPosts}</p>}
      {posts.data?.map((post) => <PostCard key={post.id} post={post} changed={posts.refresh} {...props} />)}
      {posts.moreError !== null && <Problem title={copy.loadError} error={posts.moreError} />}
      {posts.hasMore && <button type="button" className="bv-button bv-secondary bv-align-start" disabled={posts.moreBusy || posts.pending} onClick={() => void posts.more()}>{copy.more}</button>}
    </div>
  );
}
