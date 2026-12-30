import { useState } from 'react';
import { DOMAIN_URL } from '../../../../config';
import { useAuth } from '../../../../helpers/AuthContent';
import { resetUserPassword } from '../../../../api/adminUsersApi';
import { InlineAlert } from '../../../trade/TradeFields';
import Dialog from '../../../ui/Dialog';
import Icon from '../../../ui/Icon';

// Asks first, then shows the new password. It lives only in this dialog's state, so closing discards it.
export const ResetPasswordDialog = ({ username, onClose }: { username: string; onClose: () => void }) => {
  const { token } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const reset = async () => {
    setError('');
    setBusy(true);
    try {
      setPassword((await resetUserPassword({ token, username })).password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(`${DOMAIN_URL}\nUsername: ${username}\nPassword: ${password}`);
      setCopied(true);
    } catch {
      setError('Could not copy. Select the password and copy it by hand.');
    }
  };

  return (
    <Dialog
      open
      // Closing mid-request would lose the new password.
      onClose={busy ? undefined : onClose}
      title={password ? 'New password' : `Reset password for ${username}?`}
      description={
        password
          ? 'Copy it now. It will not be shown again after you close this window.'
          : 'Their current password stops working right away, and a new random one is shown to you once. They will be asked to choose their own when they next log in.'
      }
      footer={
        <div className='flex flex-wrap justify-end gap-2'>
          {password ? (
            <>
              <button type='button' className='btn btn-secondary' onClick={copy}>
                <Icon name={copied ? 'check' : 'key'} size={16} />
                {copied ? 'Copied' : 'Copy credentials'}
              </button>
              <button type='button' className='btn btn-primary' onClick={onClose}>Done</button>
            </>
          ) : (
            <>
              <button type='button' className='btn btn-ghost' disabled={busy} onClick={onClose}>Cancel</button>
              <button type='button' className='btn btn-danger' disabled={busy} onClick={reset}>
                {busy ? 'Resetting…' : 'Reset password'}
              </button>
            </>
          )}
        </div>
      }
    >
      <div className='space-y-4' role='status'>
        {password && (
          <dl className='space-y-1'>
            <div className='flex gap-2'><dt className='text-fg-muted'>Username:</dt><dd className='min-w-0 wrap-anywhere'>{username}</dd></div>
            <div className='flex gap-2'><dt className='text-fg-muted'>Password:</dt><dd className='min-w-0 select-all wrap-anywhere'>{password}</dd></div>
          </dl>
        )}
        {error && <InlineAlert>{error}</InlineAlert>}
      </div>
    </Dialog>
  );
};
