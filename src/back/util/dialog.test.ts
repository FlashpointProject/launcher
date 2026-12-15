import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDelayedDialog } from './dialog';

describe('createDelayedDialog', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not open the dialog when closed before the delay', () => {
    vi.useFakeTimers();
    const openDialog = vi.fn(() => 'dialog-id');
    const cancelDialog = vi.fn();
    const closeDialog = createDelayedDialog(openDialog, cancelDialog, {
      message: 'Calculating',
      buttons: [],
    }, 750);

    vi.advanceTimersByTime(749);
    closeDialog();
    vi.advanceTimersByTime(1);

    expect(openDialog).not.toHaveBeenCalled();
    expect(cancelDialog).not.toHaveBeenCalled();
  });

  it('opens the dialog after the delay and closes it when calculation completes', () => {
    vi.useFakeTimers();
    const openDialog = vi.fn(() => 'dialog-id');
    const cancelDialog = vi.fn();
    const closeDialog = createDelayedDialog(openDialog, cancelDialog, {
      message: 'Calculating',
      buttons: [],
    }, 750);

    vi.advanceTimersByTime(749);
    expect(openDialog).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(openDialog).toHaveBeenCalledOnce();

    closeDialog();

    expect(cancelDialog).toHaveBeenCalledWith('dialog-id');
  });
});
