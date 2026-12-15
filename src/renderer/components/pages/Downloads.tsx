import { useAppDispatch, useAppSelector } from '@renderer/hooks/useAppSelector';
import { clearDownloader, setStatus } from '@renderer/store/downloads/slice';
import { updatePreferences } from '@renderer/store/preferences/slice';
import { sizeToString } from '@shared/Util';
import * as Coerce from '@shared/utils/Coerce';
import { DownloaderStatus, DownloadWorkerState } from 'flashpoint-launcher';
import { InputField } from '../InputField';
import { SimpleButton } from '../SimpleButton';

export function DownloadsPage() {
  const dispatch = useAppDispatch();
  const downloaderState = useAppSelector((state) => state.downloads);
  const preferences = useAppSelector((state) => state.preferences);

  const onToggleState = () => {
    const newState: DownloaderStatus =
      downloaderState.state === 'running' ? 'stopped' : 'running';
    dispatch(setStatus(newState));
  };

  const onRateLimitChange = (value: string) => {
    const rateLimit = Math.max(0, Math.round(Coerce.num(value)));
    dispatch(updatePreferences({ downloadRateLimit: rateLimit }));
  };

  return (
    <div className='downloads-page'>
      <div className='downloads-page__upper'>
        <div className='downloads-page__upper-left'>
          <div>{`Task completion: ${downloaderState.done} /  ${downloaderState.total}`}</div>
          <div>
            {`Failures: ${downloaderState.failures}`}
          </div>
          <div>
            {`Total speed: ${sizeToString(downloaderState.bytesPerSecond ?? 0)}/s`}
          </div>
          <div className='downloads-page__rate-limit'>
            <span>Rate limit (KB/s):</span>
            <InputField
              editable={true}
              className='downloads-page__rate-limit-input'
              text={preferences.downloadRateLimit.toString()}
              onChange={(event) => onRateLimitChange(event.target.value)} />
            <span>{preferences.downloadRateLimit > 0 ? '' : '(unlimited)'}</span>
          </div>
        </div>
        <div className='downloads-page__upper-right'>
          <div className='downloads-page__controls'>
            <SimpleButton
              value={downloaderState.state === 'running' ? 'Stop' : 'Resume'}
              disabled={downloaderState.done === downloaderState.total}
              onClick={onToggleState}
            />
            <SimpleButton
              value='Clear'
              disabled={downloaderState.total === 0}
              onClick={() => dispatch(clearDownloader())}
            />
          </div>
          {/* <SimpleButton
            value={'Add All Missing Content'}
            onClick={onAddMissingContent}/> */}
        </div>
      </div>
      <div className='downloads-page__workers'>
        {downloaderState.workers.map((worker) => (
          <DownloadWorkerRow key={worker.id} worker={worker}/>
        ))}
      </div>
    </div>
  );
}

type DownloadWorkerProps = {
  worker: DownloadWorkerState
}

function DownloadWorkerRow({ worker }: DownloadWorkerProps) {
  const percent = Math.round(worker.stepProgress * 100);
  const bytesDownloaded = worker.bytesDownloaded ?? 0;
  const bytesTotal = worker.bytesTotal ?? 0;
  const bytesPerSecond = worker.bytesPerSecond ?? 0;

  return (
    <div className='downloads-worker'>
      <div className='downloads-worker__header'>
        <span className='downloads-worker__id'>{`Worker ${worker.id}`}</span>
        <span className='downloads-worker__task'>{worker.taskText || 'Idle'}</span>
      </div>

      {worker.text && (
        <div className='downloads-worker__steps'>{worker.text}</div>
      )}

      {/* Step progress bar */}
      <div className='downloads-worker__bar-container'>
        <div
          className='downloads-worker__bar-fill'
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className='downloads-worker__stats'>
        <span>{`${sizeToString(bytesDownloaded)} / ${bytesTotal > 0 ? sizeToString(bytesTotal) : '?'}`}</span>
        <span>{`${sizeToString(bytesPerSecond)}/s`}</span>
        <span>{`${percent}%`}</span>
      </div>
    </div>
  );
}
