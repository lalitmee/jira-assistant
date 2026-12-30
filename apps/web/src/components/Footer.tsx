import type { Me } from '../api';
import { AddIcon } from './ui/icons';
import { Button } from './ui/Button';

type Props = {
  me: Me;
  onQuickLog: () => void;
};

export function Footer({ me, onQuickLog }: Props) {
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
        ) : (
          <Button as="a" variant="secondary" size="sm" href="/auth/jira">
            Reconnect to enable logging
          </Button>
        )}
      </div>
    </footer>
  );
}
