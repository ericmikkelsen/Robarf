// Drawing Controls Web Component
class DrawingControls extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.render();
    this.setupEventListeners();
    this.initializeColors();
  }

  private generateRandomSaturatedColor(): string {
    // Generate a random hue (0-360)
    const hue = Math.floor(Math.random() * 360);
    // High saturation (80-100%)
    const saturation = 80 + Math.floor(Math.random() * 20);
    // Medium lightness for vibrant colors (45-65%)
    const lightness = 45 + Math.floor(Math.random() * 20);
    
    // Convert HSL to RGB
    const h = hue / 360;
    const s = saturation / 100;
    const l = lightness / 100;
    
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1/6) return p + (q - p) * 6 * t;
      if (t < 1/2) return q;
      if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
      return p;
    };
    
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const r = Math.round(hue2rgb(p, q, h + 1/3) * 255);
    const g = Math.round(hue2rgb(p, q, h) * 255);
    const b = Math.round(hue2rgb(p, q, h - 1/3) * 255);
    
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }

  private initializeColors() {
    const flowStrokeColor = this.shadowRoot?.getElementById('flow-stroke-color') as HTMLInputElement;
    const backgroundColor = this.shadowRoot?.getElementById('background-color') as HTMLInputElement;
    
    // Dispatch initial color events
    if (flowStrokeColor) {
      this.dispatchEvent(new CustomEvent('flow-stroke-color-change', {
        detail: { color: flowStrokeColor.value }
      }));
    }
    
    if (backgroundColor) {
      this.dispatchEvent(new CustomEvent('background-color-change', {
        detail: { color: backgroundColor.value }
      }));
    }
  }

  render() {
    if (!this.shadowRoot) return;
    
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          font-family: inherit;
        }
        
        .control-group {
          margin-bottom: 1.5rem;
        }
        
        .control-group h3 {
          margin-bottom: 0.5rem;
          color: #333;
          font-size: 0.9rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        
        .form-field {
          margin-bottom: 1rem;
        }
        
        label {
          display: block;
          margin-bottom: 0.25rem;
          font-size: 0.85rem;
          color: #555;
          font-weight: 500;
        }
        
        input, select, button {
          width: 100%;
          padding: 0.5rem;
          border: 1px solid #ddd;
          border-radius: 4px;
          font-size: 0.85rem;
          font-family: inherit;
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        
        input[type="checkbox"] {
          width: auto;
          margin-right: 0.5rem;
        }
        
        label:has(input[type="checkbox"]) {
          display: flex;
          align-items: center;
          cursor: pointer;
        }
        
        input:focus, select:focus {
          outline: none;
          border-color: #007acc;
          box-shadow: 0 0 0 2px rgba(0, 122, 204, 0.1);
        }
        
        button {
          background: #007acc;
          color: white;
          border: none;
          cursor: pointer;
          font-weight: 500;
          transition: background-color 0.2s;
        }
        
        button:hover {
          background: #005a9e;
        }
        
        button:disabled {
          background: #ccc;
          cursor: not-allowed;
        }
        
        .button-group {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.5rem;
          margin-top: 0.5rem;
        }
        
        .range-input {
          margin-bottom: 0.25rem;
        }
        
        .range-value {
          font-size: 0.75rem;
          color: #666;
          text-align: right;
        }
        
        .status {
          font-size: 0.75rem;
          color: #666;
          margin-top: 0.5rem;
          padding: 0.5rem;
          background: #f8f8f8;
          border-radius: 4px;
        }
      </style>
      
      <div class="control-group">
        <h3>Drawing Mode</h3>
        <div class="form-field">
          <label for="drawing-mode">Mode</label>
          <select id="drawing-mode">
            <option value="draw">Draw Path</option>
            <option value="erase">Erase</option>
          </select>
        </div>
        <div class="form-field">
          <label for="stroke-width">Stroke Width</label>
          <input type="range" id="stroke-width" class="range-input" min="1" max="150" value="15">
          <div class="range-value" id="stroke-width-value">15px</div>
        </div>
        <div class="form-field">
          <label for="background-color">Background Color</label>
          <input type="color" id="background-color" value="#2C1376">
        </div>
        <div class="form-field">
          <label for="flow-stroke-color">Flow Stroke Color</label>
          <input type="color" id="flow-stroke-color" value="#ff0000">
        </div>
        <div class="form-field">
          <label for="color-randomness">Color Randomness</label>
          <input type="range" id="color-randomness" class="range-input" min="0" max="100" value="50">
          <div class="range-value" id="color-randomness-value">50%</div>
        </div>
        <div class="form-field">
          <label for="stroke-randomness">Stroke Randomness</label>
          <input type="range" id="stroke-randomness" class="range-input" min="0" max="100" value="50">
          <div class="range-value" id="stroke-randomness-value">50%</div>
        </div>
        <div class="form-field">
          <label>
            <input type="checkbox" id="show-grid"> Show Grid
          </label>
        </div>
      </div>
      
      <div class="control-group">
        <h3>Flow Field Tool</h3>
        <div class="form-field">
          <label for="grid-size">Grid Resolution</label>
          <input type="range" id="grid-size" class="range-input" min="10" max="50" value="20">
          <div class="range-value" id="grid-size-value">20x20</div>
        </div>
        <div class="form-field">
          <label for="num-paths">Flow Paths</label>
          <input type="range" id="num-paths" class="range-input" min="2" max="100" value="10">
          <div class="range-value" id="num-paths-value">10 paths</div>
        </div>
        <div class="form-field">
          <label for="flow-strength">Flow Distance</label>
          <input type="range" id="flow-strength" class="range-input" min="1" max="5" step="0.5" value="3">
          <div class="range-value" id="flow-strength-value">3</div>
        </div>
        <div class="form-field">
          <label for="path-length">Stream Length</label>
          <input type="range" id="path-length" class="range-input" min="20" max="300" value="100">
          <div class="range-value" id="path-length-value">100 steps</div>
        </div>
        <div class="form-field">
          <label for="flow-proximity">Flow Proximity</label>
          <input type="range" id="flow-proximity" class="range-input" min="0.5" max="5" step="0.5" value="1">
          <div class="range-value" id="flow-proximity-value">1x</div>
        </div>
        <button id="generate-flow-field" type="button">Generate Flow</button>
      </div>
      
      <div class="control-group">
        <h3>Canvas Actions</h3>
        <div class="button-group">
          <button id="clear-canvas" type="button">Clear All</button>
          <button id="export-svg" type="button">Export SVG</button>
        </div>
      </div>
      
      <div class="status" id="status">
        Draw a path, then generate flow paths that run parallel to your drawing.
      </div>
    `;
  }

  setupEventListeners() {
    if (!this.shadowRoot) return;

    // Range input updates
    const strokeWidth = this.shadowRoot.getElementById('stroke-width') as HTMLInputElement;
    const strokeWidthValue = this.shadowRoot.getElementById('stroke-width-value');
    const gridSize = this.shadowRoot.getElementById('grid-size') as HTMLInputElement;
    const gridSizeValue = this.shadowRoot.getElementById('grid-size-value');
    const numPaths = this.shadowRoot.getElementById('num-paths') as HTMLInputElement;
    const numPathsValue = this.shadowRoot.getElementById('num-paths-value');
    const pathLength = this.shadowRoot.getElementById('path-length') as HTMLInputElement;
    const pathLengthValue = this.shadowRoot.getElementById('path-length-value');
    const flowStrength = this.shadowRoot.getElementById('flow-strength') as HTMLInputElement;
    const flowStrengthValue = this.shadowRoot.getElementById('flow-strength-value');
    const flowProximity = this.shadowRoot.getElementById('flow-proximity') as HTMLInputElement;
    const flowProximityValue = this.shadowRoot.getElementById('flow-proximity-value');
    const colorRandomness = this.shadowRoot.getElementById('color-randomness') as HTMLInputElement;
    const colorRandomnessValue = this.shadowRoot.getElementById('color-randomness-value');
    const strokeRandomness = this.shadowRoot.getElementById('stroke-randomness') as HTMLInputElement;
    const strokeRandomnessValue = this.shadowRoot.getElementById('stroke-randomness-value');

    strokeWidth?.addEventListener('input', () => {
      if (strokeWidthValue) strokeWidthValue.textContent = `${strokeWidth.value}px`;
      this.dispatchEvent(new CustomEvent('stroke-width-change', { 
        detail: { value: parseInt(strokeWidth.value) }
      }));
    });

    gridSize?.addEventListener('input', () => {
      if (gridSizeValue) gridSizeValue.textContent = `${gridSize.value}x${gridSize.value}`;
    });

    numPaths?.addEventListener('input', () => {
      if (numPathsValue) numPathsValue.textContent = `${numPaths.value} paths`;
      this.dispatchFlowFieldSettingsUpdate();
    });

    pathLength?.addEventListener('input', () => {
      if (pathLengthValue) pathLengthValue.textContent = `${pathLength.value} steps`;
    });

    flowStrength?.addEventListener('input', () => {
      if (flowStrengthValue) flowStrengthValue.textContent = flowStrength.value;
    });

    flowProximity?.addEventListener('input', () => {
      if (flowProximityValue) flowProximityValue.textContent = `${flowProximity.value}x`;
      this.dispatchFlowFieldSettingsUpdate();
    });

    colorRandomness?.addEventListener('input', () => {
      if (colorRandomnessValue) colorRandomnessValue.textContent = `${colorRandomness.value}%`;
      this.dispatchEvent(new CustomEvent('color-randomness-change', {
        detail: { value: parseInt(colorRandomness.value) }
      }));
    });

    strokeRandomness?.addEventListener('input', () => {
      if (strokeRandomnessValue) strokeRandomnessValue.textContent = `${strokeRandomness.value}%`;
      this.dispatchEvent(new CustomEvent('stroke-randomness-change', {
        detail: { value: parseInt(strokeRandomness.value) }
      }));
    });

    // Drawing mode change
    const drawingMode = this.shadowRoot.getElementById('drawing-mode') as HTMLSelectElement;
    drawingMode?.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent('drawing-mode-change', { 
        detail: { mode: drawingMode.value }
      }));
    });

    // Grid toggle
    const showGrid = this.shadowRoot.getElementById('show-grid') as HTMLInputElement;
    showGrid?.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent('toggle-grid', { 
        detail: { show: showGrid.checked }
      }));
    });

    // Color pickers
    const backgroundColor = this.shadowRoot.getElementById('background-color') as HTMLInputElement;
    backgroundColor?.addEventListener('input', () => {
      this.dispatchEvent(new CustomEvent('background-color-change', {
        detail: { color: backgroundColor.value }
      }));
    });

    const flowStrokeColor = this.shadowRoot.getElementById('flow-stroke-color') as HTMLInputElement;
    flowStrokeColor?.addEventListener('input', () => {
      this.dispatchEvent(new CustomEvent('flow-stroke-color-change', {
        detail: { color: flowStrokeColor.value }
      }));
    });

    // Button actions
    const generateBtn = this.shadowRoot.getElementById('generate-flow-field') as HTMLButtonElement;
    generateBtn?.addEventListener('click', () => {
      const flowStrengthInput = this.shadowRoot?.getElementById('flow-strength') as HTMLInputElement;
      const flowProximityInput = this.shadowRoot?.getElementById('flow-proximity') as HTMLInputElement;
      this.dispatchEvent(new CustomEvent('generate-flow-field', {
        detail: {
          gridSize: parseInt(gridSize.value),
          numPaths: parseInt(numPaths.value),
          pathLength: parseInt(pathLength.value),
          flowStrength: parseFloat(flowStrengthInput?.value || '0.8'),
          flowProximity: parseFloat(flowProximityInput?.value || '2')
        }
      }));
    });

    const clearBtn = this.shadowRoot.getElementById('clear-canvas') as HTMLButtonElement;
    clearBtn?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('clear-canvas'));
    });

    const exportBtn = this.shadowRoot.getElementById('export-svg') as HTMLButtonElement;
    exportBtn?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('export-svg'));
    });
  }

  private dispatchFlowFieldSettingsUpdate() {
    const gridSizeInput = this.shadowRoot?.getElementById('grid-size') as HTMLInputElement;
    const numPathsInput = this.shadowRoot?.getElementById('num-paths') as HTMLInputElement;
    const pathLengthInput = this.shadowRoot?.getElementById('path-length') as HTMLInputElement;
    const flowStrengthInput = this.shadowRoot?.getElementById('flow-strength') as HTMLInputElement;
    const flowProximityInput = this.shadowRoot?.getElementById('flow-proximity') as HTMLInputElement;

    this.dispatchEvent(new CustomEvent('generate-flow-field', {
      detail: {
        gridSize: parseInt(gridSizeInput?.value || '20'),
        numPaths: parseInt(numPathsInput?.value || '10'),
        pathLength: parseInt(pathLengthInput?.value || '100'),
        flowStrength: parseInt(flowStrengthInput?.value || '3'),
        flowProximity: parseFloat(flowProximityInput?.value || '2')
      }
    }));
  }

  updateStatus(message: string) {
    const status = this.shadowRoot?.getElementById('status');
    if (status) {
      status.textContent = message;
    }
  }

  setGenerating(isGenerating: boolean) {
    const generateBtn = this.shadowRoot?.getElementById('generate-flow-field') as HTMLButtonElement;
    if (generateBtn) {
      generateBtn.disabled = isGenerating;
      generateBtn.textContent = isGenerating ? 'Generating...' : 'Generate Flow';
    }
  }
}

customElements.define('drawing-controls', DrawingControls);

export default DrawingControls;