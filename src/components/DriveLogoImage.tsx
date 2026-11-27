import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getDriveFallbackUrl, resolveDriveImageUrl } from '../utils/kpiHelpers';

interface DriveLogoImageProps {
  rawUrl?: string;
  alt: string;
  className?: string;
  showErrorHint?: boolean;
}

export const DriveLogoImage: React.FC<DriveLogoImageProps> = ({
  rawUrl,
  alt,
  className = 'max-h-16 max-w-[110px] object-contain',
  showErrorHint = false,
}) => {
  const primarySrc = resolveDriveImageUrl(rawUrl);
  const fallbackSrc = getDriveFallbackUrl(rawUrl);

  const [src, setSrc] = useState(primarySrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(primarySrc);
    setFailed(false);
  }, [primarySrc]);

  if (!src) return null;

  if (failed) {
    if (!showErrorHint) return null;
    return (
      <div className="inline-flex items-center gap-1.5 text-[11px] text-[#DC2626] bg-[#FEE2E2] px-2.5 py-1 rounded-lg">
        <ImageOff className="w-3.5 h-3.5 shrink-0" />
        <span>تعذر تحميل الصورة — تأكد أن مشاركة ملف جوجل درايف عامة (أي شخص لديه الرابط)</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (fallbackSrc && src !== fallbackSrc) {
          setSrc(fallbackSrc);
        } else {
          setFailed(true);
        }
      }}
    />
  );
};
