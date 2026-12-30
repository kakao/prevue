import { useMessages } from '../messages';

export function Glyph({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 240 240" aria-hidden="true">
    <polygon points="120,40 189.3,80 120,120 50.7,80" fill="currentColor" />
    <polygon points="189.3,80 189.3,160 120,200 120,120" fill="currentColor" opacity=".62" />
    <polygon points="50.7,80 120,120 120,200 50.7,160" fill="currentColor" opacity=".34" />
    <path d="M14 44V14H44M14 196V226H44M226 44V14H196M226 196V226H196" fill="none" stroke="currentColor" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function PreparationMark() {
  return <div className="prep-mark" aria-hidden="true"><Glyph /><span>Prevue</span></div>;
}

export function PreparationScene() {
  const { phrase } = useMessages();
  return <section className="prep-slot" aria-label={phrase('prep.scene')}>
    <div className="prep-frame">
      <div className="prep-panel" aria-hidden="true"></div>
      <div className="prep-bones" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>
        <div className="prep-shine"></div>
      </div>
      <Glyph className="prep-glyph" />
      <img className="preview" alt={phrase('prep.image')} draggable={false} />
    </div>
  </section>;
}
