import { useMessages } from '../../shared/i18n/context';
import { Spinner } from '../../shared/ui/Spinner';

export function PreparationProgress() {
  const { phrase } = useMessages();
  return <section className="loading-copy">
    <h1 id="headline" role="status" aria-live="polite">{phrase('prep.phase.project')}</h1>
    <p id="detail">{phrase('prep.detail')}</p>
    <p className="prep-pill">
      <Spinner />
      <span id="now"></span>
      <span className="prep-clock" id="clock"></span>
      <span className="prep-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    </p>
    <div className="failure-help" hidden>
      <span>{phrase('prep.help.lead')}</span>
      <p>{phrase('prep.help.ask')}</p>
    </div>
  </section>;
}
