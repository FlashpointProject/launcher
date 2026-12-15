/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
import { BackOut } from '@shared/back/types';
import { downloadFile } from '@shared/Util';
import { DEFAULT_DOWNLOAD_WORKER_COUNT, normalizeDownloadWorkerCount } from '@shared/preferences/util';
import { getGameDataFilename } from '@shared/utils/misc';
import { throttle } from '@shared/utils/throttle';
import { AxiosError } from 'axios';
import { DownloaderStatus, DownloadTask, DownloadTaskStatus, DownloadWorkerState, Game, GameDataSource } from 'flashpoint-launcher';
import * as fs from 'fs-extra';
import * as path from 'node:path';
import { fpDatabase } from '.';
import { axios } from './dns';
import { downloadGameData } from './download';
import { BackState } from './types';
import { EventQueue } from './util/EventQueue';
import { promiseSleep } from './util/misc';
import { SpeedTracker } from './util/SpeedTracker';
import { TokenBucket } from './util/TokenBucket';
import { WrappedEventEmitter } from './util/WrappedEventEmitter';

export interface Downloader {
  on  (event: string, listener: (...args: any[]) => void): this;
  once(event: string, listener: (...args: any[]) => void): this;

  on(event: 'workerChange', handler: (workerState: DownloadWorkerState) => void): this;
  once(event: 'workerChange', handler: (workerState: DownloadWorkerState) => void): this;

  on(event: 'statusChange', listener: (status: DownloaderStatus) => void): this;
  once(event: 'statusChange', listener: (status: DownloaderStatus) => void): this;

  on(event: 'taskChange', listener: (task: DownloadTask) => void): this;
  once(event: 'taskChange', listener: (task: DownloadTask) => void): this;
  off(event: 'taskChange', listener: (task: DownloadTask) => void): this;
}

export class Downloader extends WrappedEventEmitter {
  private tasks: Record<string, DownloadTask> = {}; // Queue of tasks to be executed
  private workers: DownloadWorker[] = []; // Array of workers
  private idleWorkers: DownloadWorker[] = []; // Array of idle workers
  public databaseQueue: EventQueue = new EventQueue;
  public status: DownloaderStatus;
  public readonly speedBucket: TokenBucket;
  private total: number = 0;
  private done: number = 0;
  private failures: number = 0;
  private targetWorkerCount: number;
  private nextWorkerId = 1;
  private metricsTimer: NodeJS.Timeout | undefined;
  private totalSpeedTracker = new SpeedTracker(5000);

  constructor(
    public readonly flashpointPath: string,
    public readonly dataPacksFolderPath: string,
    public readonly imageFolderPath: string,
    public readonly onDemandBaseUrl: string,
    public readonly sources: GameDataSource[],
    public state: BackState
  ) {
    super();
    this.speedBucket = new TokenBucket(Math.max(0, state.preferences?.downloadRateLimit ?? 0) * 1024);
    const workerCount = normalizeDownloadWorkerCount(state.preferences?.downloadWorkerCount ?? DEFAULT_DOWNLOAD_WORKER_COUNT);
    this.targetWorkerCount = workerCount;
    log.debug('Downloads', `Starting downloader with ${workerCount} workers`);
    for (let i = 0; i < workerCount; i++) {
      this.createWorker();
    }
    this.status = 'stopped';
  }

  public start() {
    if (this.status === 'stopped') {
      this.status = 'running';
      this.startMetricsTimer();
      this.assignWaitingTasks();
      this.emit('statusChange', this.status);
      this.sendStatusUpdate();
    }
  }

  public stop() {
    if (this.status === 'running') {
      this.status = 'stopped';
      this.stopMetricsTimer();
      this.totalSpeedTracker.reset();
      // Abort all workers and reset them to the idle queue
      for (const worker of this.workers) {
        worker.abort();
      }
      this.idleWorkers = [...this.workers]; // Reset all workers to idle
      this.emit('statusChange', this.status);
      this.sendStatusUpdate();
    }
  }

  public async clear() {
    this.status = 'stopped';
    this.stopMetricsTimer();
    this.totalSpeedTracker.reset();
    for (const worker of this.workers) {
      worker.abort();
    }
    await promiseSleep(1000);
    this.tasks = {};
    this.total = 0;
    this.done = 0;
    this.failures = 0;
    this.status = 'running';

    this.sendWholeState();
  }

  public getTotal(): number {
    return this.total;
  }

  public getDone(): number {
    return this.done;
  }

  public getFailures(): number {
    return this.failures;
  }

  public getTotalRate(): number {
    return this.totalSpeedTracker.getRate();
  }

  public recordDownloadedBytes(bytes: number): void {
    this.totalSpeedTracker.add(bytes);
  }

  public setRateLimit(bytesPerSecond: number): void {
    this.speedBucket.setRate(Math.max(0, bytesPerSecond));
    this.sendStatusUpdate();
  }

  public setWorkerCount(workerCount: number): void {
    this.targetWorkerCount = normalizeDownloadWorkerCount(workerCount);

    while (this.workers.length > this.targetWorkerCount && this.idleWorkers.length > 0) {
      this.removeWorker(this.idleWorkers[this.idleWorkers.length - 1]);
    }

    while (this.workers.length < this.targetWorkerCount) {
      this.createWorker();
    }

    if (this.status === 'running') {
      this.assignWaitingTasks();
    }
    this.sendWholeState();
  }

  public getTasks(): Record<string, DownloadTask> {
    return this.tasks;
  }

  public getWorkerStates(): DownloadWorkerState[] {
    return this.workers.map(worker => worker.getState());
  }

  public addTasks(games: Game[]) {
    // Bulk send updates in sets of up to 2500
    let addedCount = 0;
    for (const game of games) {
      if (!this.tasks[game.id]) {
        const newTask: DownloadTask = {
          status: 'waiting',
          game: {
            id: game.id,
            title: game.title,
          },
          errors: [],
        };
        this.tasks[game.id] = newTask;
        this.total++;
        addedCount++;
        this.assignTaskToIdleWorker(newTask);
        this.emit('taskChange', newTask);
      }
    }

    this.sendStatusUpdate();
    return addedCount;
  }

  private sendStatusUpdate()
  {
    this.state.socketServer.broadcast(BackOut.UPDATE_DOWNLOADER_STATUS, {
      status: this.status,
      total: this.total,
      done: this.done,
      failures: this.failures,
      bytesPerSecond: this.getTotalRate(),
    });
  }

  private sendWholeState() {
    this.state.socketServer.broadcast(BackOut.UPDATE_DOWNLOADER_WHOLE_STATE, {
      state: this.status,
      workers: this.getWorkerStates(),
      total: this.total,
      done: this.done,
      failures: this.failures,
      bytesPerSecond: this.getTotalRate(),
    });
  }

  private createWorker() {
    const worker = new DownloadWorker(this, this.nextWorkerId++);
    this.workers.push(worker);
    this.idleWorkers.push(worker);
  }

  private removeWorker(worker: DownloadWorker) {
    const workerIndex = this.workers.indexOf(worker);
    if (workerIndex > -1) {
      this.workers.splice(workerIndex, 1);
    }
    const idleWorkerIndex = this.idleWorkers.indexOf(worker);
    if (idleWorkerIndex > -1) {
      this.idleWorkers.splice(idleWorkerIndex, 1);
    }
  }

  private assignWaitingTasks() {
    while (this.idleWorkers.length > 0) {
      const nextTask = this.getNextTask();
      if (!nextTask) {
        return;
      }
      this.assignTaskToIdleWorker(nextTask);
    }
  }

  private startMetricsTimer() {
    if (this.metricsTimer !== undefined) {
      return;
    }
    this.metricsTimer = setInterval(() => {
      if (this.status !== 'running') {
        return;
      }
      for (const worker of this.workers) {
        this.broadcastWorkerState(worker);
      }
      this.sendStatusUpdate();
    }, 500);
  }

  private stopMetricsTimer() {
    if (this.metricsTimer !== undefined) {
      clearInterval(this.metricsTimer);
      this.metricsTimer = undefined;
    }
  }

  public addTask(game: Game): boolean {
    if (!this.tasks[game.id]) {
      const newTask: DownloadTask = {
        status: 'waiting',
        game: {
          id: game.id,
          title: game.title,
        },
        errors: [],
      };
      this.tasks[game.id] = newTask;
      this.assignTaskToIdleWorker(newTask);
      this.emit('taskChange', newTask);
      this.sendStatusUpdate();
      return true;
    }
    return false;
  }

  public getNextTask(): DownloadTask | undefined {
    const nextTaskKey = Object.keys(this.tasks).find(key => this.tasks[key].status === 'waiting');
    if (nextTaskKey) {
      return this.tasks[nextTaskKey];
    }
  }

  private assignTaskToIdleWorker(task: DownloadTask): void {
    if (this.status === 'running' && this.idleWorkers.length > 0) {
      const worker = this.idleWorkers.shift(); // Get the first idle worker
      if (worker) {
        task.errors = [];
        task.status = 'in_progress';
        this.emit('taskChange', task);
        worker.assignTask(task);
      }
    }
  }

  // Mark the URL as successfully processed
  public signalStatus(worker: DownloadWorker, gameId: string, status: DownloadTaskStatus, errors: string[]): void {
    worker.finishTask();
    const retireWorker = this.workers.length > this.targetWorkerCount;
    if (retireWorker) {
      this.removeWorker(worker);
    } else {
      this.broadcastWorkerState(worker);
      if (!this.idleWorkers.includes(worker)) {
        this.idleWorkers.push(worker);
      }
    }
    if (this.tasks[gameId]) {
      if (this.status === 'running') {
        this.tasks[gameId].status = status;
        this.tasks[gameId].errors = errors;
        this.emit('taskChange', this.tasks[gameId]);
      } else {
        this.tasks[gameId].status = 'waiting';
        this.emit('taskChange', this.tasks[gameId]);
      }
    }

    if (status === 'success')
    {
      this.done++;
    }

    if (status === 'failure' && this.status === 'running') {
      log.error('Downloader', `Download failure for ${gameId}: ${errors}`);
      this.failures++;
    }

    const nextTask = this.getNextTask();
    if (nextTask) {
      this.assignTaskToIdleWorker(nextTask);
    } else if (this.idleWorkers.length === this.workers.length) {
      // No tasks remaining, all workers idle, stop
      this.stop();
    }
    this.sendStatusUpdate();
    if (retireWorker) {
      this.sendWholeState();
    }
  }

  public onWorkerUpdate(worker: DownloadWorker) {
    this.broadcastWorkerState(worker);
    this.sendStatusUpdate();
  }

  private broadcastWorkerState(worker: DownloadWorker) {
    const state = worker.getState();
    this.state.socketServer.broadcast(BackOut.UPDATE_DOWNLOADER_STATE_WORKER, state);
    this.emit('workerChange', state);
  }
}

class DownloadWorker {
  private abortController: AbortController | null = null;
  private step = 1;
  private totalSteps = 3;
  private stepProgress = 0.0;
  private taskText = '';
  private statusText = '';
  private bytesDownloaded = 0;
  private bytesTotal = 0;
  private speedTracker = new SpeedTracker();
  private notifyProgress: () => void;

  constructor(
    private downloader: Downloader,
    private id: number,
  ) {
    this.notifyProgress = throttle(() => this.downloader.onWorkerUpdate(this), 200);
  }

  public getState(): DownloadWorkerState {
    return {
      id: this.id,
      step: this.step,
      totalSteps: this.totalSteps,
      stepProgress: this.stepProgress,
      taskText: this.taskText,
      text: this.statusText,
      bytesDownloaded: this.bytesDownloaded,
      bytesTotal: this.bytesTotal,
      bytesPerSecond: this.speedTracker.getRate(),
    };
  }

  public getRate(): number {
    return this.speedTracker.getRate();
  }

  public finishTask(): void {
    this.resetTransferMetrics();
    this.step = 1;
    this.stepProgress = 0;
    this.taskText = '';
    this.statusText = '';
  }

  private resetTransferMetrics(): void {
    this.speedTracker.reset();
    this.bytesDownloaded = 0;
    this.bytesTotal = 0;
  }

  private updateDownloadedBytes(bytes: number): void {
    if (!Number.isFinite(bytes)) {
      return;
    }
    const clamped = Math.max(this.bytesDownloaded, bytes);
    const delta = clamped - this.bytesDownloaded;
    if (delta > 0) {
      this.speedTracker.add(delta);
      this.downloader.recordDownloadedBytes(delta);
    }
    this.bytesDownloaded = clamped;
    if (this.bytesTotal < clamped) {
      this.bytesTotal = clamped;
    }
  }

  // Start the worker to begin processing URLs
  public async assignTask(task: DownloadTask): Promise<void> {
    this.abortController = new AbortController(); // Create a new AbortController for the task
    const { signal } = this.abortController;
    await this.execute(signal, task);
  }

  private async execute(signal: AbortSignal, task: DownloadTask): Promise<void> {
    this.taskText = `Downloading '${task.game.title}'...`;
    this.step = 1;
    this.stepProgress = 0;
    this.statusText = 'Downloading logo...';
    this.resetTransferMetrics();
    this.downloader.onWorkerUpdate(this);
    const gameInfo = task.game;
    const gameId = gameInfo.id;
    const errors: string[] = [];

    const game = await fpDatabase.findGame(gameId);
    if (!game) {
      errors.push(`Failed to find game with id ${gameId}`);
      this.downloader.signalStatus(this, gameId, 'failure', errors);
      return;
    }

    // Download game images
    const logoPath = path.join(this.downloader.flashpointPath, this.downloader.imageFolderPath, game.logoPath);
    const ssPath = path.join(this.downloader.flashpointPath, this.downloader.imageFolderPath, game.screenshotPath);

    if (!fs.existsSync(logoPath)) {
      try {
        await this.downloadImage(game.logoPath, signal);
      } catch (e) {
        this.downloader.signalStatus(this, gameId, 'failure', errors);
        errors.push(`Failed downloading game logo: ${e}`);
      }
    }

    if (signal.aborted) {
      this.downloader.signalStatus(this, gameId, 'failure', errors);
      return;
    }

    this.statusText = 'Downloading screenshot...';
    this.step = 2;
    this.stepProgress = 0;
    this.resetTransferMetrics();
    this.downloader.onWorkerUpdate(this);

    if (!fs.existsSync(ssPath)) {
      try {
        await this.downloadImage(game.screenshotPath, signal);
      } catch (e) {
        errors.push(`Failed downloading game screenshot: ${e}`);
      }
    }

    if (signal.aborted) {
      this.downloader.signalStatus(this, gameId, 'failure', errors);
      return;
    }

    this.statusText = 'Downloading game data...';
    this.step = 3;
    this.stepProgress = 0;
    this.resetTransferMetrics();
    this.downloader.onWorkerUpdate(this);

    const foundGameData = await fpDatabase.findGameData(game.id);

    // Download game data
    if (foundGameData) {
      for (const gameData of foundGameData) {
        // Calc the path on disk and check if the file already matches
        const realPath = path.join(this.downloader.flashpointPath, this.downloader.dataPacksFolderPath, getGameDataFilename(gameData));
        if (fs.existsSync(realPath)) {
          if (gameData.presentOnDisk === false) {
            gameData.presentOnDisk = true;
            await new Promise<void>((resolve, reject) => {
              this.downloader.databaseQueue.push(async () => {
                try {
                  await fpDatabase.saveGameData({
                    id: gameData.id,
                    gameId: gameId,
                    path: realPath,
                    presentOnDisk: true,
                  });
                  await fpDatabase.saveGame({
                    id: gameId,
                    activeDataOnDisk: true
                  });
                  resolve();
                } catch (err) {
                  reject(err);
                }
              });
            });
          }
          continue;
        }

        // Did not find matching file, try and download
        this.resetTransferMetrics();
        this.stepProgress = 0;
        try {
          await downloadGameData(gameData.id, this.downloader.state, signal, (progress) => {
            this.stepProgress = Math.max(0, Math.min(1, progress / 100));
            if (this.bytesTotal > 0) {
              this.updateDownloadedBytes(this.bytesTotal * this.stepProgress);
            }
            this.notifyProgress();
          }, (details) => {
            if (details.downloadSize > 0) {
              this.bytesTotal = details.downloadSize;
            }
            if (details.downloadedSize !== undefined) {
              this.updateDownloadedBytes(details.downloadedSize);
            } else if (this.bytesTotal > 0) {
              this.updateDownloadedBytes(this.bytesTotal * this.stepProgress);
            }
            this.notifyProgress();
          }, this.downloader.speedBucket);
          if (this.bytesTotal > 0) {
            this.updateDownloadedBytes(this.bytesTotal);
          }
        } catch (e) {
          errors.push(`Failed downloading game data: ${e}`);
        }

        this.statusText = 'Done';
        this.stepProgress = 1;
        this.downloader.onWorkerUpdate(this);

        if (signal.aborted) {
          this.downloader.signalStatus(this, gameId, 'failure', errors);
          return;
        }
      }
    }

    if (errors.length > 0) {
      this.downloader.signalStatus(this, gameId, 'failure', errors);
    } else {
      this.downloader.signalStatus(this, gameId, 'success', errors);
    }
  }

  private async downloadImage(subPath: string, signal: AbortSignal) {
    const url = this.downloader.onDemandBaseUrl + (this.downloader.onDemandBaseUrl.endsWith('/') ? '' : '/') + subPath;
    const imageFolder = path.join(this.downloader.flashpointPath, this.downloader.imageFolderPath);
    const filePath = path.join(imageFolder, subPath);
    await fs.ensureDir(path.dirname(filePath));

    this.resetTransferMetrics();
    this.stepProgress = 0;
    try {
      await downloadFile(axios, url, filePath, signal,
        (percent) => {
          this.stepProgress = Math.max(0, Math.min(1, percent / 100));
          this.notifyProgress();
        },
        (details) => {
          if (details.downloadSize > 0) {
            this.bytesTotal = details.downloadSize;
          }
          if (details.downloadedSize !== undefined) {
            this.updateDownloadedBytes(details.downloadedSize);
          }
          this.notifyProgress();
        },
        undefined,
        this.downloader.speedBucket);
      this.stepProgress = 1;
      this.downloader.onWorkerUpdate(this);
    } catch (err) {
      if ((err as AxiosError).response?.status !== 404) {
        throw err;
      }
    }
  }

  // Abort the current task
  public abort(): void {
    if (this.abortController) {
      this.abortController.abort(); // Trigger the abort signal
    }
  }
}
