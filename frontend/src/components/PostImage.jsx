import { useState } from 'react';

export default function PostImage({ src, alt = '', className, fallback = null }) {
  const [failedSource, setFailedSource] = useState(null);

  if (!src) return null;
  if (failedSource === src) return fallback;

  return <img alt={alt} className={className} onError={() => setFailedSource(src)} src={src} />;
}
