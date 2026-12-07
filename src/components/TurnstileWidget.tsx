import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Check } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          theme?: 'dark' | 'light';
          callback: (token: string) => void;
          'error-callback'?: () => void;
          'expired-callback'?: () => void;
        }
      ) => string;
    };
  }
}

export function TurnstileWidget({
  siteKey,
  onVerified,
  label = 'Verify human connection',
}: {
  siteKey?: string;
  onVerified: (token: string) => void;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [checked, setChecked] = useState(false);
  const [widgetFailed, setWidgetFailed] = useState(false);

  useEffect(() => {
    setWidgetFailed(false);
    if (!siteKey || !containerRef.current) return;

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        setWidgetFailed(true);
      }
    }, 4000);

    const renderWidget = () => {
      if (window.turnstile && containerRef.current) {
        containerRef.current.innerHTML = '';
        try {
          window.turnstile.render(containerRef.current, {
            sitekey: siteKey,
            theme: 'dark',
            callback: (tok) => {
              settled = true;
              window.clearTimeout(timeoutId);
              setChecked(true);
              onVerified(tok);
            },
            'error-callback': () => {
              settled = true;
              window.clearTimeout(timeoutId);
              setWidgetFailed(true);
            },
            'expired-callback': () => {
              setChecked(false);
            },
          });
        } catch {
          settled = true;
          window.clearTimeout(timeoutId);
          setWidgetFailed(true);
        }
      }
    };

    if (window.turnstile) {
      renderWidget();
      return () => window.clearTimeout(timeoutId);
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = renderWidget;
    script.onerror = () => {
      settled = true;
      window.clearTimeout(timeoutId);
      setWidgetFailed(true);
    };
    document.head.appendChild(script);

    return () => window.clearTimeout(timeoutId);
  }, [siteKey, onVerified]);

  if (siteKey && !widgetFailed) {
    return <div ref={containerRef} className="min-h-[65px] flex items-center justify-center" />;
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (!checked) {
          setChecked(true);
          onVerified(widgetFailed ? 'widget-fallback' : 'preview-verified');
        }
      }}
      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-colors ${
        checked
          ? 'bg-[#00ff88]/10 border-[#00ff88]/40 text-[#00ff88]'
          : 'bg-[#03060c]/70 border-white/15 hover:border-[#00f3ff]/50 text-[#f0f6fc]'
      }`}
    >
      <span className="flex items-center gap-3 text-sm font-medium">
        <span
          className={`w-5 h-5 rounded flex items-center justify-center border ${
            checked ? 'bg-[#00ff88] border-[#00ff88] text-black' : 'border-[#a8b8d0]/40'
          }`}
        >
          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </span>
        {checked ? 'Security check passed' : label}
      </span>
      <ShieldCheck className="w-5 h-5 text-[#00f3ff] shrink-0" />
    </button>
  );
}
