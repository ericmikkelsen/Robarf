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
    // Default to Huge preset and gradient enabled
    const hugeOption = this.shadowRoot?.querySelector('.preset-option[data-preset="huge"]') as HTMLElement | null;
    if (hugeOption) {
      this.applyPreset('huge');
    }
    const gradientColors = this.shadowRoot?.getElementById('gradient-colors') as HTMLInputElement | null;
    if (gradientColors) {
      // Defer initial dispatches to ensure listeners are bound in main
      setTimeout(() => {
        this.dispatchEvent(new CustomEvent('gradient-colors-toggle', {
          detail: { enabled: true }
        }));
        // Also re-dispatch current stroke width and flow field settings
        const strokeWidth = this.shadowRoot?.getElementById('stroke-width') as HTMLInputElement | null;
        if (strokeWidth) {
          this.dispatchEvent(new CustomEvent('stroke-width-change', {
            detail: { value: parseInt(strokeWidth.value) }
          }));
        }
        this.dispatchFlowFieldSettingsUpdate();
      }, 0);
    }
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
          padding: 1rem .25rem;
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
        
        input[type="color"] {
          height: 48px;
          cursor: pointer;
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
          height: 32px;
          cursor: pointer;
          box-sizing: border-box;
        }
        
        .range-input::-webkit-slider-thumb {
          width: 44px;
          height: 44px;
          cursor: pointer;
        }
        
        .range-input::-moz-range-thumb {
          width: 44px;
          height: 44px;
          cursor: pointer;
        }
        
        .range-value {
          font-size: 0.75rem;
          color: #666;
          text-align: right;
        }
        
        .preset-group {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 0.5rem;
          margin: 1rem 0;
        }
        
        .preset-option {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1rem .25rem;
          border: 1px solid #ddd;
          border-radius: 4px;
          cursor: pointer;
          font-size: 0.85rem;
          transition: all 0.2s;
        }
        
        .preset-option input[type="radio"] {
          display: none;
        }
        
        .preset-option:hover {
          background: #f0f0f0;
        }
        
        .preset-option input[type="radio"]:checked + label {
          font-weight: 600;
        }
        
        .preset-option.active {
          background: #007acc;
          color: white;
          border-color: #007acc;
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
      
      <div class="button-group" style="grid-template-columns: 1fr 1fr 1fr 1fr 1fr;">
        <input type="color" id="background-color" value="#2C1376" title="Background Color">
        <input type="color" id="flow-stroke-color" value="#ff0000" title="Stroke Color">
        <a id="export-svg" href="#" class="button" style="display: inline-block; text-align: center; text-decoration: none;">Export</a>
        <a id="save-png" href="#" class="button" style="display: inline-block; text-align: center; text-decoration: none;">Save PNG</a>
        <button id="clear-canvas" type="button">Clear</button>
      </div>
      
      <div class="preset-group">
        <label class="preset-option" data-preset="small">
          <input type="radio" name="preset" value="small">
          Small
        </label>
        <label class="preset-option" data-preset="medium">
          <input type="radio" name="preset" value="medium">
          Medium
        </label>
        <label class="preset-option" data-preset="large">
          <input type="radio" name="preset" value="large">
          Large
        </label>
        <label class="preset-option active" data-preset="huge">
          <input type="radio" name="preset" value="huge" checked>
          Huge
        </label>
      </div>
      
      <div class="control-group">
        <h3>Color</h3>
        <div class="form-field">
          <label for="color-randomness">Color Randomness</label>
          <input type="range" id="color-randomness" class="range-input" min="0" max="100" value="50">
          <div class="range-value" id="color-randomness-value">50%</div>
        </div>
        <div class="form-field">
          <label for="gradient-colors">
            <input type="checkbox" id="gradient-colors" checked />
            Use gradient colors
          </label>
        </div>
      </div>
      
      <div class="control-group">
        <h3>Paths</h3>
        <div class="form-field">
          <label for="num-paths">Flow Paths</label>
          <input type="range" id="num-paths" class="range-input" min="2" max="100" value="6">
          <div class="range-value" id="num-paths-value">6 paths</div>
        </div>
        <div class="form-field">
          <label for="gutter">Gutter (px)</label>
          <input type="range" id="gutter" class="range-input" min="1" max="50" step="1" value="6">
          <div class="range-value" id="gutter-value">6px</div>
        </div>
      </div>
      
      <div class="control-group">
        <h3>Stroke</h3>
        <div class="form-field">
          <label for="stroke-width">Stroke Width</label>
          <input type="range" id="stroke-width" class="range-input" min="1" max="150" value="8">
          <div class="range-value" id="stroke-width-value">8px</div>
        </div>
        <div class="form-field">
          <label for="stroke-randomness">Stroke Randomness</label>
          <input type="range" id="stroke-randomness" class="range-input" min="0" max="100" value="50">
          <div class="range-value" id="stroke-randomness-value">50%</div>
        </div>
      </div>
    `;
  }

  setupEventListeners() {
    if (!this.shadowRoot) return;

    // Range input updates
    const strokeWidth = this.shadowRoot.getElementById('stroke-width') as HTMLInputElement;
    const strokeWidthValue = this.shadowRoot.getElementById('stroke-width-value');
    const numPaths = this.shadowRoot.getElementById('num-paths') as HTMLInputElement;
    const numPathsValue = this.shadowRoot.getElementById('num-paths-value');
    const gutter = this.shadowRoot.getElementById('gutter') as HTMLInputElement;
    const gutterValue = this.shadowRoot.getElementById('gutter-value');
    const colorRandomness = this.shadowRoot.getElementById('color-randomness') as HTMLInputElement;
    const colorRandomnessValue = this.shadowRoot.getElementById('color-randomness-value');
    const strokeRandomness = this.shadowRoot.getElementById('stroke-randomness') as HTMLInputElement;
    const strokeRandomnessValue = this.shadowRoot.getElementById('stroke-randomness-value');
    const gradientColors = this.shadowRoot.getElementById('gradient-colors') as HTMLInputElement;

    strokeWidth?.addEventListener('input', () => {
      if (strokeWidthValue) strokeWidthValue.textContent = `${strokeWidth.value}px`;
      this.dispatchEvent(new CustomEvent('stroke-width-change', { 
        detail: { value: parseInt(strokeWidth.value) }
      }));
      this.checkPresetMatch();
    });

    numPaths?.addEventListener('input', () => {
      if (numPathsValue) numPathsValue.textContent = `${numPaths.value} paths`;
      this.dispatchFlowFieldSettingsUpdate();
      this.checkPresetMatch();
    });

    gutter?.addEventListener('input', () => {
      if (gutterValue) gutterValue.textContent = `${gutter.value}px`;
      this.dispatchFlowFieldSettingsUpdate();
      this.checkPresetMatch();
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

    // Gradient toggle
    gradientColors?.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent('gradient-colors-toggle', {
        detail: { enabled: !!gradientColors.checked }
      }));
    });


    // Drawing mode removed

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
    const clearBtn = this.shadowRoot.getElementById('clear-canvas') as HTMLButtonElement;
    clearBtn?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('clear-canvas'));
    });

    // Remove all event listeners from export-svg and save-png
    const exportSvg = this.shadowRoot.getElementById('export-svg');
    if (exportSvg) {
      exportSvg.replaceWith(exportSvg.cloneNode(true));
    }
    const savePng = this.shadowRoot.getElementById('save-png');
    if (savePng) {
      savePng.replaceWith(savePng.cloneNode(true));
    }

    // Preset buttons
    const presetOptions = this.shadowRoot.querySelectorAll('.preset-option');
    presetOptions.forEach(option => {
      option.addEventListener('click', () => {
        const preset = (option as HTMLElement).dataset.preset;
        this.applyPreset(preset || 'medium');
        
        // Update active state
        presetOptions.forEach(opt => opt.classList.remove('active'));
        option.classList.add('active');
      });
    });
  }

  private applyPreset(preset: string) {
    const presets = {
      small: { strokeWidth: 4, numPaths: 3, gutter: 3 },
      medium: { strokeWidth: 8, numPaths: 6, gutter: 6 },
      large: { strokeWidth: 16, numPaths: 12, gutter: 12 },
      huge: { strokeWidth: 5, numPaths: 50, gutter: 24 }
    };

    const config = presets[preset as keyof typeof presets] || presets.medium;

    // Update stroke width
    const strokeWidth = this.shadowRoot?.getElementById('stroke-width') as HTMLInputElement;
    const strokeWidthValue = this.shadowRoot?.getElementById('stroke-width-value');
    if (strokeWidth && strokeWidthValue) {
      strokeWidth.value = config.strokeWidth.toString();
      strokeWidthValue.textContent = `${config.strokeWidth}px`;
      this.dispatchEvent(new CustomEvent('stroke-width-change', {
        detail: { value: config.strokeWidth }
      }));
    }

    // Update num paths
    const numPaths = this.shadowRoot?.getElementById('num-paths') as HTMLInputElement;
    const numPathsValue = this.shadowRoot?.getElementById('num-paths-value');
    if (numPaths && numPathsValue) {
      numPaths.value = config.numPaths.toString();
      numPathsValue.textContent = `${config.numPaths} paths`;
    }

    // Update gutter
    const gutter = this.shadowRoot?.getElementById('gutter') as HTMLInputElement;
    const gutterValue = this.shadowRoot?.getElementById('gutter-value');
    if (gutter && gutterValue) {
      gutter.value = config.gutter.toString();
      gutterValue.textContent = `${config.gutter}px`;
    }

    // Dispatch flow field settings update
    this.dispatchFlowFieldSettingsUpdate();
  }

  private dispatchFlowFieldSettingsUpdate() {
    const numPathsInput = this.shadowRoot?.getElementById('num-paths') as HTMLInputElement;
    const gutterInput = this.shadowRoot?.getElementById('gutter') as HTMLInputElement;

    this.dispatchEvent(new CustomEvent('generate-flow-field', {
      detail: {
        numPaths: parseInt(numPathsInput?.value || '10'),
        gutter: parseInt(gutterInput?.value || '10')
      }
    }));
  }

  // Allow external code to set the export anchor's href/download
  public setExportHref(href: string, filename?: string) {
    if (!this.shadowRoot) return;
    const exportLink = this.shadowRoot.getElementById('export-svg') as HTMLAnchorElement | null;
    if (exportLink) {
      exportLink.href = href;
      if (filename) exportLink.download = filename;
    }
  }

  private checkPresetMatch() {
    const strokeWidth = this.shadowRoot?.getElementById('stroke-width') as HTMLInputElement;
    const numPaths = this.shadowRoot?.getElementById('num-paths') as HTMLInputElement;
    const gutter = this.shadowRoot?.getElementById('gutter') as HTMLInputElement;

    if (!strokeWidth || !numPaths || !gutter) return;

    const currentValues = {
      strokeWidth: parseInt(strokeWidth.value),
      numPaths: parseInt(numPaths.value),
      gutter: parseInt(gutter.value)
    };

    const presets = {
      small: { strokeWidth: 4, numPaths: 3, gutter: 3 },
      medium: { strokeWidth: 8, numPaths: 6, gutter: 6 },
      large: { strokeWidth: 16, numPaths: 12, gutter: 12 },
      huge: { strokeWidth: 32, numPaths: 24, gutter: 24 }
    };

    // Check if current values match any preset
    let matchesPreset = false;
    for (const presetValues of Object.values(presets)) {
      if (
        currentValues.strokeWidth === presetValues.strokeWidth &&
        currentValues.numPaths === presetValues.numPaths &&
        currentValues.gutter === presetValues.gutter
      ) {
        matchesPreset = true;
        break;
      }
    }

    // If no match, deselect all presets
    if (!matchesPreset) {
      const presetOptions = this.shadowRoot?.querySelectorAll('.preset-option');
      presetOptions?.forEach(opt => opt.classList.remove('active'));
    }
  }
}

customElements.define('drawing-controls', DrawingControls);

export default DrawingControls;
