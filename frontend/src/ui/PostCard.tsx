import { memo } from 'react';
import type { Post, Tell } from '../game/types';
import { Avatar, FutureTime, LiveText, MorphText } from './Bits';

interface Props {
  post: Post;
  streak: number;
  lens: boolean;
  read: boolean;
  assist: boolean;
  out: 'approve' | 'delete' | 'quarantine' | null;
  stamp: { label: string; tone: string } | null;
  compact?: boolean;
}

function bodyTell(tells: Tell[]): Tell | undefined {
  return tells.find((t) => t === 'repetition' || t === 'knows-you' || t === 'mirror');
}

export const PostCard = memo(function PostCard({ post, streak, lens, read, assist, out, stamp, compact }: Props) {
  const has = (t: Tell) => post.tells.includes(t);
  const cls = ['qz-post', 'qz-panel'];
  if (lens) cls.push('is-lens');
  if (read) cls.push('is-read');
  if (assist) cls.push('is-assist');
  if (post.story) cls.push('is-story');
  if (out) cls.push(`is-out-${out}`);
  const bt = bodyTell(post.tells);

  return (
    <article className={cls.join(' ')} aria-label={`Post by ${post.name}`} data-glitch>
      {stamp && (
        <div className={`qz-post__stamp tone-${stamp.tone}`} aria-hidden="true">
          {stamp.label}
        </div>
      )}
      <header className="qz-post__head">
        <Avatar initials={post.initials} hue={post.hue} eyes={post.avatar === 'eyes'} />
        <div className="qz-post__who">
          <div className="qz-post__name">
            {post.name}{' '}
            <span className="qz-post__meta" style={{ display: 'inline' }} {...(has('wrong-name') ? { 'data-tell': 'wrong-name' } : {})}>
              {post.handle}
            </span>
          </div>
          <div className="qz-post__meta">
            {post.time.kind === 'future' ? <FutureTime offset={post.time.offset} /> : post.time.label}
            {' · '}
            <span {...(has('joined-future') ? { 'data-tell': 'joined-future' } : {})}>{post.joined}</span>
          </div>
        </div>
        <span className={`qz-chip tone-${post.chip.tone}`}>{post.chip.label}</span>
      </header>

      <p className="qz-post__body">
        {post.morphTo ? (
          <MorphText from={post.body} to={post.morphTo} streak={streak} />
        ) : (
          <LiveText text={post.body} streak={streak} tell={bt} />
        )}
      </p>

      {post.attachment && !compact && (
        <div className={`qz-attach${post.attachment.type === 'link' ? ' qz-attach--link' : ''}`} style={{ '--hue': post.attachment.hue } as React.CSSProperties}>
          <div className="qz-attach__img">{post.attachment.type === 'link' ? '↗' : null}</div>
          <div>
            <div className="qz-attach__kicker">{post.attachment.type === 'listing' ? 'Marketplace' : post.attachment.type === 'link' ? 'Link preview' : 'Photo'}</div>
            <div className="qz-attach__title">{post.attachment.title}</div>
            <div className="qz-attach__sub">
              <LiveText text={post.attachment.subtitle} streak={streak} tell={post.attachment.subtitle.includes('{realTimePlus3}') ? 'future-time' : undefined} />
            </div>
          </div>
        </div>
      )}

      <footer className="qz-post__foot" {...(has('impossible-stats') ? { 'data-tell': 'impossible-stats' } : {})}>
        <span>
          <span className="heart">♥</span> {post.likes}
        </span>
        <span>↻ {post.reposts}</span>
        <span>💬 {post.comments}</span>
        <span className="postid">#{post.id.toString().padStart(6, '0')}</span>
      </footer>
    </article>
  );
});
