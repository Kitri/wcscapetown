'use client';

import { useState } from 'react';
import { videoEmbed } from '@/lib/routineVote/shared';

export default function VideoEmbed({ url, label, poster }: { url: string; label: string; poster?: string }) {
  const v = videoEmbed(url);
  const [failed, setFailed] = useState(false);
  if (v.kind === 'none' || failed) {
    return (
      <div className="aspect-video w-full rounded-xl bg-text-dark/5 flex items-center justify-center text-text-dark/50 text-sm">
        {failed ? 'Video no longer available' : 'Video coming soon'}
      </div>
    );
  }
  if (v.kind === 'iframe') {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
        <iframe
          src={v.src}
          title={label}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }
  if (v.kind === 'video') {
    return (
      <video
        src={v.src}
        poster={poster}
        onError={() => setFailed(true)}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full rounded-xl bg-black"
      />
    );
  }
  return (
    <a
      href={v.src}
      target="_blank"
      rel="noreferrer"
      className="flex aspect-video w-full items-center justify-center rounded-xl bg-text-dark text-cloud-dancer font-semibold"
    >
      ▶ Watch {label}
    </a>
  );
}
