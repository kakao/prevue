import { useMessages } from '../messages';

export function PreparationProgress() {
  const { phrase } = useMessages();
  return <section className="loading-copy">
    <h1 id="headline" role="status" aria-live="polite">{phrase('prep.phase.project')}</h1>
    <p id="detail">{phrase('prep.detail')}</p>
    <p className="prep-pill">
      <svg className="prep-spinner" viewBox="0 0 14 14" aria-hidden="true"><circle className="prep-track" cx="7" cy="7" r="5" /><circle className="prep-arc" cx="7" cy="7" r="5" /></svg>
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
