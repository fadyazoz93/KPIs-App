import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, Check, Clock, ShieldCheck } from 'lucide-react';
import { ComplianceStatus, getComplianceText } from '../utils/kpiHelpers';

interface AnimatedCheckToggleProps {
  checked: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Morphs an empty circle into a #10B981 green badge with SVG stroke-dashoffset draw
 * and subtle scale(1.12) spring bounce (250ms ease-out). Frozen cleanly on print.
 */
export const AnimatedCheckToggle: React.FC<AnimatedCheckToggleProps> = ({
  checked,
  size = 'md',
  className = '',
}) => {
  const dim = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const svgDim = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full shrink-0 transition-colors duration-250 ease-out ${dim} ${
        checked
          ? 'bg-[#10B981] text-white animate-check-badge'
          : 'border-2 border-slate-300 bg-white'
      } ${className}`}
    >
      {checked && (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          className={svgDim}
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.2 8.4L6.5 11.6L12.8 4.6" className="animate-check-path" />
        </svg>
      )}
    </span>
  );
};

interface StatusBadgeProps {
  status: ComplianceStatus;
  compact?: boolean;
}

/**
 * Unified Soft Pill Semantic Status Badge:
 * - Compliant: #DCFCE7 / #10B981
 * - Warning / Near: #FEF3C7 / #F59E0B
 * - Critical / Missed: #FEE2E2 / #EF4444
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, compact = false }) => {
  if (status === 'none') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-500 font-medium whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <span>{getComplianceText(status)}</span>
      </span>
    );
  }

  if (status === 'met') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] text-[#10B981] font-semibold whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <Check
          className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} animate-icon-heartbeat`}
          strokeWidth={2.5}
        />
        <span className="text-[#059669]">{getComplianceText(status)}</span>
      </span>
    );
  }

  if (status === 'near') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] text-[#F59E0B] font-semibold whitespace-nowrap ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <Clock
          className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} animate-icon-sway`}
          strokeWidth={2.2}
        />
        <span className="text-[#B45309]">{getComplianceText(status)}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] text-[#EF4444] font-semibold whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <AlertTriangle
        className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} animate-icon-wiggle`}
        strokeWidth={2.2}
      />
      <span className="text-[#DC2626]">{getComplianceText(status)}</span>
    </span>
  );
};

export interface ClinicalAlertItem {
  id: string;
  policyCode: string;
  kpiName: string;
  value: number;
  target: number;
  unit: string;
  status: 'missed' | 'near';
}

interface AlertBellButtonProps {
  alerts: ClinicalAlertItem[];
  periodLabel: string;
  onInspectAlerts: () => void;
}

/**
 * Interactive Notification & Alert Bell with a gentle concentric pulse ring
 * that stops once acknowledged/clicked.
 */
export const AlertBellButton: React.FC<AlertBellButtonProps> = ({
  alerts,
  periodLabel,
  onInspectAlerts,
}) => {
  const [open, setOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const hasActivePulse = alerts.length > 0 && !acknowledged;

  useEffect(() => {
    if (alerts.length === 0) {
      setAcknowledged(false);
    }
  }, [alerts.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleToggle = () => {
    setOpen((prev) => !prev);
    if (!acknowledged && alerts.length > 0) {
      setAcknowledged(true);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="تنبيهات مؤشرات الأداء"
        className="relative p-2.5 rounded-full text-slate-600 hover:text-[#0D9488] hover:bg-teal-50/70 transition-all duration-250 ease-out"
      >
        {hasActivePulse && (
          <span
            aria-hidden="true"
            className="animate-alert-ring pointer-events-none absolute inset-1 rounded-full border-2 border-[#F59E0B]"
          />
        )}
        <Bell className={`w-4 h-4 ${hasActivePulse ? 'animate-icon-wiggle' : ''}`} />
        {alerts.length > 0 && (
          <span
            className={`absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-num font-bold flex items-center justify-center ${
              alerts.some((a) => a.status === 'missed')
                ? 'bg-[#EF4444] text-white'
                : 'bg-[#F59E0B] text-white'
            }`}
          >
            {alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-80 bg-white border border-slate-200 rounded-2xl shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-slate-900">تنبيهات الجودة والأداء</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{periodLabel}</div>
            </div>
            {alerts.length === 0 ? (
              <ShieldCheck className="w-4 h-4 text-[#10B981]" />
            ) : (
              <span className="text-[11px] font-num font-semibold text-slate-500">
                {alerts.length} تنبيه
              </span>
            )}
          </div>

          {alerts.length === 0 ? (
            <div className="p-5 text-center space-y-1.5">
              <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#DCFCE7] text-[#10B981]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-slate-800">
                جميع المؤشرات مطابقة للمستهدف
              </div>
              <p className="text-[11px] text-slate-500">
                لا توجد مؤشرات دون المستهدف في آخر فترة مسجلة.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {alerts.map((item) => (
                <div key={item.id} className="px-4 py-3 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.kpiName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        {item.policyCode} · المستهدف {item.target}
                        {item.unit}
                      </div>
                    </div>
                    <span
                      className={`font-num text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        item.status === 'missed'
                          ? 'bg-[#FEE2E2] text-[#DC2626]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {item.value}
                      {item.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onInspectAlerts();
              }}
              className="w-full text-center text-xs font-semibold text-[#0D9488] hover:text-[#0F766E] transition-colors"
            >
              مراجعة التقارير البيانية الكاملة
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface EcgLoaderProps {
  label?: string;
  size?: 'sm' | 'md';
}

/**
 * Medical Loading State: Smooth pulsing ECG (heartbeat) SVG stroke animation.
 */
export const EcgLoader: React.FC<EcgLoaderProps> = ({ label, size = 'md' }) => {
  const width = size === 'sm' ? 36 : 56;
  const height = size === 'sm' ? 18 : 26;

  return (
    <span className="inline-flex items-center gap-2 text-[#0D9488]" role="status">
      <svg
        width={width}
        height={height}
        viewBox="0 0 64 28"
        fill="none"
        className="overflow-visible shrink-0"
        aria-hidden="true"
      >
        <path
          d="M2 15H16L21 7L26 23L32 4L38 20L42 15H62"
          stroke="#CBD5E1"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M2 15H16L21 7L26 23L32 4L38 20L42 15H62"
          stroke="#0D9488"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-ecg-stroke"
        />
      </svg>
      {label && <span className="text-xs font-medium text-slate-600">{label}</span>}
    </span>
  );
};
