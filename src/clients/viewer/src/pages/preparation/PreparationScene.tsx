import { useMessages } from '../../shared/i18n/context';
import { Glyph } from '../../shared/ui/Glyph';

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
