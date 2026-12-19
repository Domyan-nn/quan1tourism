import { ArrowRight, Check, CircleAlert, ShieldCheck } from "lucide-react";

export function SparkleIcon() {
  return <span aria-hidden="true">✧</span>;
}
export function GlobeIcon() {
  return <ShieldCheck size={17} />;
}

export function Checklist({
  ok,
  label,
  vi,
  onFix,
}: {
  ok: boolean;
  label: string;
  vi: boolean;
  onFix: () => void;
}) {
  return (
    <div className="checklist-item">
      <span className={ok ? "ready" : "missing"}>
        {ok ? (
          <Check size={16} aria-label={vi ? "Đạt" : "Complete"} />
        ) : (
          <CircleAlert
            size={16}
            aria-label={vi ? "Cần bổ sung" : "Incomplete"}
          />
        )}
      </span>
      <span>{label}</span>
      {!ok && (
        <button className="text-button" onClick={onFix}>
          {vi ? "Bổ sung" : "Complete"}
          <ArrowRight size={13} />
        </button>
      )}
    </div>
  );
}
