import { DOC_IMAGES } from './docImages';

const box = (field) => ({ maxWidth: DOC_IMAGES[field].place[0], maxHeight: DOC_IMAGES[field].place[1] });

/** The company stamp and the signature, side by side. Nothing when neither is set. */
export function StampAndSign({ images, className = '' }) {
  if (!images.seal && !images.signature) return null;
  return (
    <div className={`flex items-end justify-end gap-3 ${className}`}>
      {images.seal && <img src={images.seal} alt="Company stamp" className="block object-contain shrink-0" style={box('sealUrl')} />}
      {images.signature && <img src={images.signature} alt="Authorised signature" className="block object-contain min-w-0" style={{ ...box('authorizedSignatureUrl'), ...(images.seal && { maxWidth: 150 }) }} />}
    </div>
  );
}

/** The company's own watermark, faint and behind the text. The sheet must have `isolation: isolate`. */
export function WatermarkImage({ src }) {
  if (!src) return null;
  return (
    <div aria-hidden="true" className="absolute left-0 top-0 w-full flex items-center justify-center pointer-events-none select-none" style={{ height: 1123, zIndex: -1 }}>
      <img src={src} alt="" className="object-contain" style={{ ...box('watermarkUrl'), opacity: 0.09 }} />
    </div>
  );
}
