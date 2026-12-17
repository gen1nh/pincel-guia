import { useRef, useState, type ComponentProps } from 'react';
import { useBenchSpotlight, useStaggerEntrance } from './studio-motion';

export function youtubeThumbnail(id: string) {
  return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
}

export function youtubeWatchUrl(id: string) {
  return 'https://www.youtube.com/watch?v=' + id;
}

export function youtubeEmbedUrl(id: string) {
  return 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1';
}

export function MediaGrid({
  columns = 2,
  compact = false,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { columns?: 2 | 4; compact?: boolean }) {
  const gridRef = useRef<HTMLDivElement>(null);
  useBenchSpotlight(gridRef, '.media-card');
  useStaggerEntrance(gridRef, '.media-card', columns, { y: 0 });
  return (
    <div
      ref={gridRef}
      {...props}
      className={className ? `media-grid ${className}` : 'media-grid'}
      data-columns={columns}
      data-layout={compact ? 'compact' : undefined}
    >
      {children}
    </div>
  );
}

export function CoverImage({
  alt = '',
  loading = 'lazy',
  className,
  onLoad,
  onError,
  ...props
}: ComponentProps<'img'>) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <img
      {...props}
      ref={(node) => {
        if (node?.complete && node.naturalWidth > 0 && !loaded) {
          setLoaded(true);
        }
      }}
      alt={alt}
      loading={loading}
      decoding="async"
      data-loaded={loaded ? 'true' : undefined}
      className={className ? `cover-image ${className}` : 'cover-image'}
      onLoad={(event) => {
        setLoaded(true);
        onLoad?.(event);
      }}
      onError={(event) => {
        setFailed(true);
        onError?.(event);
      }}
    />
  );
}

export function VideoCover({
  id,
  width = 480,
  height = 360,
  fallback,
  ...props
}: Omit<ComponentProps<'img'>, 'id' | 'src'> & {
  id: string;
  fallback?: ComponentProps<'img'>['children'];
}) {
  const [broken, setBroken] = useState(false);
  if (broken) return <>{fallback ?? null}</>;

  return (
    <CoverImage
      {...props}
      width={width}
      height={height}
      src={youtubeThumbnail(id)}
      onLoad={(event) => {
        // YouTube serves a 120x90 grey tombstone when a video thumbnail is missing.
        if (event.currentTarget.naturalWidth === 120) setBroken(true);
        props.onLoad?.(event);
      }}
      onError={(event) => {
        setBroken(true);
        props.onError?.(event);
      }}
    />
  );
}

export function MediaCard({
  image,
  priority = false,
  title,
  description,
  ...button
}: Omit<ComponentProps<'button'>, 'title' | 'children'> & {
  image?: string;
  priority?: boolean;
  title: string;
  description: string;
}) {
  return (
    <button {...button} type="button" className="media-card">
      <span className="media-card-cover">
        {image && (
          <CoverImage
            src={image}
            width={480}
            height={270}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : undefined}
          />
        )}
      </span>
      <span className="media-card-copy">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
    </button>
  );
}
