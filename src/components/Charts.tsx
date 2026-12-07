export function DonutStatusChart({
  active,
  unused,
  expired,
}: {
  active: number;
  unused: number;
  expired: number;
}) {
  const total = active + unused + expired;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const activeLen = total > 0 ? (active / total) * circumference : 0;
  const unusedLen = total > 0 ? (unused / total) * circumference : 0;
  const expiredLen = total > 0 ? (expired / total) * circumference : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 140 140" className="w-36 h-36 -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="16"
          />
          {total > 0 && (
            <>
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#00ff88"
                strokeWidth="16"
                strokeDasharray={`${activeLen} ${circumference}`}
                strokeDashoffset={0}
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#00f3ff"
                strokeWidth="16"
                strokeDasharray={`${unusedLen} ${circumference}`}
                strokeDashoffset={-activeLen}
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#ff3366"
                strokeWidth="16"
                strokeDasharray={`${expiredLen} ${circumference}`}
                strokeDashoffset={-(activeLen + unusedLen)}
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-orbitron text-xl font-bold text-[#f0f6fc] tabular-nums">{total}</span>
          <span className="text-[11px] font-mono-tech text-[#a8b8d0]">KEYS</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-[#a8b8d0] flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#00ff88]" /> Active
          </span>
          <span className="font-mono-tech font-medium text-[#f0f6fc] tabular-nums">{active}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#a8b8d0] flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#00f3ff]" /> Unused Stock
          </span>
          <span className="font-mono-tech font-medium text-[#f0f6fc] tabular-nums">{unused}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#a8b8d0] flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#ff3366]" /> Expired
          </span>
          <span className="font-mono-tech font-medium text-[#f0f6fc] tabular-nums">{expired}</span>
        </div>
      </div>
    </div>
  );
}

export function KeysBarChart({
  data,
}: {
  data: Array<{ date: string; count: number }>;
}) {
  const max = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="w-full pt-2">
      <div className="flex items-end gap-2 h-40">
        {data.map((item) => {
          const pct = Math.max(4, Math.round((item.count / max) * 100));
          return (
            <div key={item.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <span className="text-[11px] font-mono-tech text-[#a8b8d0] tabular-nums">
                {item.count}
              </span>
              <div className="w-full max-w-[34px] h-28 flex items-end bg-white/[0.03] rounded-t-md overflow-hidden">
                <div
                  className="w-full rounded-t-md bg-gradient-to-t from-[#0066ff] to-[#00f3ff] transition-all duration-300"
                  style={{ height: `${item.count === 0 ? 4 : pct}%`, opacity: item.count === 0 ? 0.25 : 1 }}
                  title={`${item.date}: ${item.count} keys`}
                />
              </div>
              <span className="text-[10px] font-mono-tech text-[#557777] tabular-nums">
                {item.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
