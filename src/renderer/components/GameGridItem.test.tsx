import { getGameImageURL } from '@renderer/Util';
import { ScreenshotPreviewMode } from '@shared/BrowsePageLayout';
import { createMockGame } from '@test/mocks/game';
import { render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { GameGridItem } from './GameGridItem';

describe('GameGridItem', () => {
  it('show screenshot with delay', async () => {
    const user = userEvent.setup();
    const testGame = createMockGame({
      screenshotPath: 'screenshot.png',
      logoPath: 'logo.png',
    });

    const { container } = render(
      <GameGridItem
        game={testGame}
        upperIcons={[]}
        lowerIcons={[]}
        extreme={false}
        screenshotPreviewMode={ScreenshotPreviewMode.ON}
        screenshotPreviewDelay={50}
        hideExtremeScreenshots={true}
        logoVersion={1}
        isSelected={true}
        isDragged={false} />
    );

    const imageDiv = container.querySelector('.game-grid-item__thumb__image');
    expect(imageDiv).not.toBeUndefined();
    expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);

    // Change to screenshot after hovering for at least 50ms
    await user.hover(imageDiv as any);
    expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);
    await waitFor(() => {
      expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.screenshotPath, 1)})`);
    }, { timeout: 100 });

    // Change back to logo with unhovering
    await user.unhover(imageDiv as any);
    expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);
  });

  it('hide extreme screenshot on hover', async () => {
    const user = userEvent.setup();
    const testGame = createMockGame({
      screenshotPath: 'screenshot.png',
      logoPath: 'logo.png',
    });

    const { container } = render(
      <GameGridItem
        game={testGame}
        upperIcons={[]}
        lowerIcons={[]}
        extreme={true}
        screenshotPreviewMode={ScreenshotPreviewMode.ON}
        screenshotPreviewDelay={50}
        hideExtremeScreenshots={true}
        logoVersion={1}
        isSelected={true}
        isDragged={false} />
    );

    const imageDiv = container.querySelector('.game-grid-item__thumb__image');
    expect(imageDiv).not.toBeUndefined();
    expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);

    // Make sure the screenshot does not show after the 50ms hover time
    await user.hover(imageDiv as any);
    expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);
    await waitFor(() => {
      expect(imageDiv).toHaveStyle(`background-image: url(${getGameImageURL(testGame.logoPath, 1)})`);
    }, { timeout: 100 });
  });
});
