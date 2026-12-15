import { setMainState } from '@renderer/store/main/slice';
import { renderWithProviders } from '@test/redux';
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SplashScreen } from './SplashScreen';

describe('SplashScreen', () => {
  it('should unmount shortly after loaded all', async () => {
    const { container, store } = renderWithProviders(<SplashScreen/>);

    expect(container.querySelector('.splash-screen')).toBeInTheDocument();

    act(() => store.dispatch(setMainState({
      loadedAll: true,
    })));

    // Wait for it to disappear (with timeout slightly longer than the fade-out delay)
    await waitFor(
      () => {
        expect(container.querySelector('.splash-screen')).not.toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });

  it('shows a spinner while the database is being moved', () => {
    const { container, getByText, store } = renderWithProviders(<SplashScreen/>);

    act(() => store.dispatch(setMainState({
      databaseMigrationInProgress: true,
    })));

    expect(getByText('Moving Database')).toBeInTheDocument();
    expect(container.querySelector('.lds-spinner')).toBeInTheDocument();
  });
});
