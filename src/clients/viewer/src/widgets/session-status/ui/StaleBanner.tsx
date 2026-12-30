import { useState } from 'react';
import type { Message, ViewerState } from '../../../entities/session';
import { Alert } from '../../../shared/ui/Alert';
import styles from './StaleBanner.module.css';

export function StaleBanner({ rows, serverText }: { rows: ViewerState['stale']; serverText(message: Message): string }) {
  const [shown, setShown] = useState(rows);
  const open = rows.length > 0;
  if (open && rows !== shown) setShown(rows);

  return <div className={styles.banner} id="staleBar" data-open={open || undefined}>
    <div className={styles.clip}>
      <div className={styles.rows} id="staleRows">
        {shown.map((row, index) => <div className={styles.row} key={index}>
          <span className={styles.icon} aria-hidden="true"><Alert /></span>
          <div className={styles.text}>
            <span className={styles.head}>{serverText(row.head)}</span>
            <span className={styles.why}>{row.why.map(serverText).join(' · ')}</span>
          </div>
        </div>)}
      </div>
    </div>
  </div>;
}
