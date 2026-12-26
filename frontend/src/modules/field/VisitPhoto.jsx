import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { assetUrl } from '../../utils/assetUrl';

/** A visit photo that opens full size, or a plain note when there is none or it cannot be loaded. */
export default function VisitPhoto({ src, alt, className = '', link = true }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className={`flex flex-col items-center justify-center gap-1 bg-paper-100 px-1 text-center text-[11px] leading-tight text-paper-500 ${className}`}>
        <ImageOff className="h-5 w-5" aria-hidden />{src ? 'Photo missing' : 'No photo saved'}
      </span>
    );
  }
  const img = <img src={assetUrl(src)} alt={alt} loading="lazy" onError={() => setBroken(true)} className={`object-cover ${className}`} />;
  return link ? <a href={assetUrl(src)} target="_blank" rel="noopener noreferrer" className="block" title="Open the full photo">{img}</a> : img;
}
