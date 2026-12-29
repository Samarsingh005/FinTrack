import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { Modal } from './Modal';

/**
 * The discreet way into Real mode: one plain field. It looks like an ordinary profile switcher,
 * and every wrong entry gets the same answer, so nothing about other names is revealed.
 */
export function AccessDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const unlock = useApp((s) => s.unlock);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setValue('');
      setMessage('');
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    const result = await unlock(value);
    setBusy(false);
    if (result === 'ok') {
      setValue('');
      onClose();
    } else if (result === 'locked') {
      setMessage('Too many tries. Wait a moment, then try again.');
    } else if (result === 'unavailable') {
      setMessage('This device isn’t set up for that yet.');
    } else {
      setMessage('That didn’t match. Try again.');
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Switch profile">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm text-mute">Profile name</span>
          <input
            className="field"
            type="password"
            name="profile-name"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            data-1p-ignore
            data-lpignore="true"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setMessage('');
            }}
            autoFocus
          />
        </label>
        {message && (
          <p role="alert" className="text-sm text-ruby">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy || value.trim() === ''}>
            {busy ? 'Checking' : 'Switch'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
