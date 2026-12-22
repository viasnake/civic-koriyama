import { officialAedGuideUrl } from "../../shared/aedLocations";

export function OfficialAedGuideLink({ className }: { className?: string }) {
  return (
    <a href={officialAedGuideUrl} target="_blank" rel="noreferrer" className={className}>
      郡山市のAEDマップ案内<span className="sr-only">（新しいタブで開きます）</span>
    </a>
  );
}
