import { useState } from 'react';
import { assetUrl, initialsOf } from '../../utils/assetUrl';

/** Round profile photo, or initials on the role colour when there is no photo. */
export default function UserAvatar({ name, photo, color = '#393185', size = 34, className = '' }) {
  const [broken, setBroken] = useState('');
  const src = assetUrl(photo);
  const showPhoto = src && broken !== src;
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 text-white font-bold select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)), background: showPhoto ? '#E2E5EE' : color, boxShadow: `0 0 0 2px ${color}33` }}
    >
      {showPhoto ? (
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setBroken(src)} />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}
