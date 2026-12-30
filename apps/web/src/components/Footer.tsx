import { useEffect, useState } from 'react';
import { getJiraAuthorizationUrl, isAppsScript, type Me } from '../api';
import { Button } from './ui/Button';
import { AddIcon } from './ui/icons';

type Props = {
  me: Me;
  onQuickLog: () => void;
};

export function Footer({ me, onQuickLog }: Props) {
  const hosted = isAppsScript();
  const [reconnectHref, setReconnectHref] = useState<string | null>(hosted ? null : '/auth/jira');

  useEffect(() => {
    if (!hosted || me.canWrite) return;
    let active = true;
    getJiraAuthorizationUrl()
      .then((url) => {
        if (active) setReconnectHref(url);
      })
      .catch(() => {
        if (active) setReconnectHref(null);
      });
    return () => {
      active = false;
    };
  }, [hosted, me.canWrite]);

  return (
    <footer className="app-footer">
      <div className="app-footer-left">
        <span className="app-footer-dot" aria-hidden="true" />
        <span className="app-footer-site">{me.siteName}</span>
        <span className="app-footer-sep" aria-hidden="true">
          ·
        </span>
        <span className="app-footer-user">{me.displayName}</span>
      </div>
      <div className="app-footer-right">
        {me.canWrite ? (
          <Button variant="primary" size="sm" onClick={onQuickLog}>
            <AddIcon className="btn-icon-inline" />
            Log work
          </Button>
        ) : reconnectHref ? (
          <Button
            as="a"
            variant="secondary"
            size="sm"
            href={reconnectHref}
            target={hosted ? '_top' : undefined}
          >
            Reconnect to enable logging
          </Button>
        ) : (
          <Button variant="secondary" size="sm" disabled>
            Preparing reconnect…
          </Button>
        )}
      </div>
    </footer>
  );
}
