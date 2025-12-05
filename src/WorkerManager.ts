// Worker Communication Manager
export class WorkerManager {
  private worker: Worker;
  private messageId = 0;
  private pendingMessages = new Map<number, { resolve: Function; reject: Function }>();

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', this.handleMessage.bind(this));
    this.worker.addEventListener('error', this.handleError.bind(this));
  }

  private handleMessage(event: MessageEvent) {
    const { type, data, id, error } = event.data;
    
    if (id && this.pendingMessages.has(id)) {
      const { resolve, reject } = this.pendingMessages.get(id)!;
      this.pendingMessages.delete(id);
      
      if (error) {
        reject(new Error(error));
      } else {
        resolve(data);
      }
    }
  }

  private handleError(error: ErrorEvent) {
    console.error('Worker error:', error);
  }

  private sendMessage<T>(type: string, data?: any): Promise<T> {
    const id = ++this.messageId;
    
    return new Promise<T>((resolve, reject) => {
      this.pendingMessages.set(id, { resolve, reject });
      this.worker.postMessage({ type, data, id });
      
      // Set timeout for message
      setTimeout(() => {
        if (this.pendingMessages.has(id)) {
          this.pendingMessages.delete(id);
          reject(new Error(`Worker message timeout: ${type}`));
        }
      }, 30000); // 30 second timeout
    });
  }

  async initialize(): Promise<void> {
    await this.sendMessage('init');
  }

  async generateFlowField(
    pathPoints: number[], 
    gridWidth: number, 
    gridHeight: number, 
    cellSize: number
  ): Promise<number[]> {
    return this.sendMessage<number[]>('generateFlowField', {
      pathPoints,
      gridWidth,
      gridHeight,
      cellSize
    });
  }

  async generateFlowPaths(
    flowField: number[],
    gridWidth: number,
    gridHeight: number,
    cellSize: number,
    numPaths: number,
    pathPoints: number[],
    gutter: number = 2,
    strokeWidth: number = 1,
    strokeRandomness: number = 0,
    pressureValues?: number[],
    pathMode: string = 'ribbon'
  ): Promise<number[][]> {
    return this.sendMessage('generateFlowPaths', {
      flowField,
      gridWidth,
      gridHeight,
      cellSize,
      numPaths,
      pathPoints,
      gutter,
      strokeWidth,
      strokeRandomness,
      pressureValues,
      pathMode
    });
  }

  terminate() {
    this.worker.terminate();
  }
}