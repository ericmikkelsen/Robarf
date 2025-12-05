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
    // Gradient enabled by default
    const gradientColors = this.shadowRoot?.getElementById('gradient-colors') as HTMLInputElement | null;
    const gradientEndColor = this.shadowRoot?.getElementById('gradient-end-color') as HTMLInputElement | null;
    if (gradientColors) {
      // Defer initial dispatches to ensure listeners are bound in main
      setTimeout(() => {
        this.dispatchEvent(new CustomEvent('gradient-colors-toggle', {
          detail: { enabled: true }
        }));
        // Dispatch gradient end color
        if (gradientEndColor) {
          this.dispatchEvent(new CustomEvent('gradient-end-color-change', {
            bubbles: true,
            composed: true,
            detail: { color: gradientEndColor.value }
          }));
        }
        // Also re-dispatch current stroke width and flow field settings
        const strokeWidth = this.shadowRoot?.getElementById('stroke-width') as HTMLInputElement | null;
        if (strokeWidth) {
          this.dispatchEvent(new CustomEvent('stroke-width-change', {
            detail: { value: parseInt(strokeWidth.value) }
          }));
        }
        // Dispatch color and stroke randomness
        const colorRandomness = this.shadowRoot?.getElementById('color-randomness') as HTMLInputElement | null;
        if (colorRandomness) {
          this.dispatchEvent(new CustomEvent('color-randomness-change', {
            detail: { value: parseInt(colorRandomness.value) }
          }));
        }
        const strokeRandomness = this.shadowRoot?.getElementById('stroke-randomness') as HTMLInputElement | null;
        if (strokeRandomness) {
          this.dispatchEvent(new CustomEvent('stroke-randomness-change', {
            detail: { value: parseInt(strokeRandomness.value) }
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
          background: #000;
          color: #fff;
          
          /* Range Slider Variables */
          --thumb-color: #000;
          --thumb-border-color: #fff;
          --track-color: #fff;
          --thumb-height: 3rem;
          --thumb-width: 3rem;
          --track-height: 0.5rem;
          --thumb-margin-top: calc((var(--track-height) / 2) - (var(--thumb-height) / 2));
        }
        
        .control-group {
          margin-bottom: 1.5rem;
        }
        
        .control-group h3 {
          margin-bottom: 0.5rem;
          color: #fff;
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
          color: #ccc;
          font-weight: 500;
        }

        /* Base styles for checkbox and radio inputs */
        input[type="checkbox"],
        input[type="radio"] {
          width: auto;
          padding: 0;
          margin-right: 0.5rem;
          accent-color: #fff;
          border: none;
          background: none;
          cursor: pointer;
        }

        /* Labels containing checkboxes or radios */
        label:has(input[type="checkbox"]),
        label:has(input[type="radio"]) {
          display: inline-flex;
          align-items: center;
          cursor: pointer;
          margin-bottom: 0.25rem;
          margin-right: 1rem;
          padding: 1.5rem 0.25rem 1.5rem 0;
          border-radius: 1rem;
          width: auto;
        }

        label:has(input[type="checkbox"]):focus-within,
        label:has(input[type="radio"]):focus-within {
          outline: 2px solid #767676;
        }
        
        input, select, button {
          width: 100%;
          padding: 1rem .25rem;
          border: 1px solid #333;
          border-radius: 4px;
          font-size: 0.85rem;
          font-family: inherit;
          background: #1a1a1a;
          color: #fff;
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        
        input[type="color"] {
          height: 48px;
          cursor: pointer;
          border: 2px solid #333;
          background: #000;
        }

        .mode-fieldset {
          appearance: none;
          border: 0px;
          padding: 0;
          margin-bottom: 1rem;
        }

        .mode-fieldset legend {
          padding: 0 0.5rem;
          font-size: 0.85rem;
          font-weight: 600;
          color: #ccc;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .radio-group {
          display: flex;
          gap: 1rem;
        }
         
        input:focus, select:focus {
          outline: none;
          border-color: #666;
          box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.1);
        }
        
        button {
          background: #222;
          color: #fff;
          border: 1px solid #444;
          cursor: pointer;
          font-weight: 500;
          transition: background-color 0.2s;
        }
        
        button:hover {
          background: #333;
        }
        
        button:disabled {
          background: #111;
          color: #666;
          cursor: not-allowed;
        }
        
        .button, a.button {
          display: inline-block;
          text-align: center;
          text-decoration: none;
          background: #222;
          color: #fff;
          border: 1px solid #444;
          cursor: pointer;
          font-weight: 500;
          transition: background-color 0.2s;
          padding: 1rem .25rem;
          border-radius: 4px;
          font-size: 0.85rem;
          font-family: inherit;
          box-sizing: border-box;
        }
        
        .button:hover, a.button:hover {
          background: #333;
        }
        
        .button-group {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.5rem;
          margin-top: 0.5rem;
        }
        
        .range-input {
          -webkit-appearance: none;
          appearance: none;
          background: transparent;
          cursor: pointer;
          width: 100%;
          margin: 1.5rem 0;
          height: auto; /* Allow height to be determined by content */
          padding: 0; /* Remove padding from input reset */
          border: none; /* Remove border from input reset */
        }
        
        /* Focus Styles */
        .range-input:focus {
          outline: none;
        }

        /* Track Styles */
        .range-input::-webkit-slider-runnable-track {
          background: var(--track-color);
          height: var(--track-height);
          border-radius: 0.5rem;
        }
        
        .range-input::-moz-range-track {
          background: var(--track-color);
          height: var(--track-height);
          border-radius: 0.5rem;
        }

        /* Thumb Styles */
        .range-input::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          margin-top: var(--thumb-margin-top);
          background-color: var(--thumb-color);
          height: var(--thumb-height);
          width: var(--thumb-width);
          border: 1px solid var(--thumb-border-color);
          border-radius: 100rem; /* Optional: rounded corners for thumb */
        }
        
        .range-input::-moz-range-thumb {
          border: none;
          border-radius: 0;
          background-color: var(--thumb-color);
          height: var(--thumb-height);
          width: var(--thumb-width);
          border: 1px solid var(--thumb-border-color);
          border-radius: 0.25rem; /* Optional: rounded corners for thumb */
        }

        /* Focus Styles for Thumb */
        .range-input:focus::-webkit-slider-thumb {
          outline: 2px solid #767676;
          outline-offset: 0.125rem;
        }

        .range-input:focus::-moz-range-thumb {
          outline: .25rem solid #767676;
          outline-offset: 0.25rem;
        }
        
        .range-value {
          font-size: 0.75rem;
          color: #999;
          text-align: right;
        }
        
        .status {
          font-size: 0.75rem;
          color: #999;
          margin-top: 0.5rem;
          padding: 0.5rem;
          background: #1a1a1a;
          border-radius: 4px;
          border: 1px solid #333;
        }
      </style>
      
      <div class="button-group" style="grid-template-columns: 1fr 1fr 1fr;">
        <input type="color" id="background-color" value="#2C1376" title="Background Color">
        <a id="export-svg" href="#" class="button">Export</a>
        <a id="save-png" href="#" class="button">Save PNG</a>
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
        <div class="form-field">
          <label for="gradient-end-color">Gradient End Color</label>
          <input type="color" id="gradient-end-color" value="#0000ff">
        </div>
      </div>
      
      <div class="control-group">
        <h3>Paths</h3>
        <div class="form-field">
          <label for="num-paths">Flow Paths</label>
          <input type="range" id="num-paths" class="range-input" min="2" max="100" value="20">
          <div class="range-value" id="num-paths-value">20 paths</div>
        </div>
        <div class="form-field">
          <label for="gutter">Gutter (px)</label>
          <input type="range" id="gutter" class="range-input" min="0" max="30" step="1" value="0">
          <div class="range-value" id="gutter-value">0px</div>
        </div>
        <fieldset id="path-mode" class="mode-fieldset">
          <legend>Paint Mode</legend>
          <div class="radio-group">
            <label>
              <input type="radio" name="path-mode" value="ribbon" checked />
              Ribbon
            </label>
            <label>
              <input type="radio" name="path-mode" value="train" />
              Train
            </label>
          </div>
        </fieldset>

      </div>
      
      <div class="control-group">
        <h3>Stroke</h3>
        <div class="form-field">
          <label for="stroke-width">Stroke Width</label>
          <input type="range" id="stroke-width" class="range-input" min="1" max="150" value="5">
          <div class="range-value" id="stroke-width-value">5px</div>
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

    // Helper for range input event binding
    const bindRangeInput = (inputId: string, valueId: string, eventName: string, valueTransform: (v: string) => any, extra?: () => void) => {
      const input = this.shadowRoot!.getElementById(inputId) as HTMLInputElement;
      const valueEl = this.shadowRoot!.getElementById(valueId);
      input?.addEventListener('input', () => {
        if (valueEl) valueEl.textContent = valueTransform(input.value);
        this.dispatchEvent(new CustomEvent(eventName, { detail: { value: valueTransform(input.value) } }));
        if (extra) extra();
      });
    };

    bindRangeInput('stroke-width', 'stroke-width-value', 'stroke-width-change', v => parseInt(v));
    bindRangeInput('num-paths', 'num-paths-value', 'generate-flow-field', v => parseInt(v) + ' paths', () => { this.dispatchFlowFieldSettingsUpdate(); });
    bindRangeInput('gutter', 'gutter-value', 'generate-flow-field', v => v + 'px', () => { this.dispatchFlowFieldSettingsUpdate(); });
    
    const pathModeRadios = this.shadowRoot!.querySelectorAll('input[name="path-mode"]');
    pathModeRadios.forEach(radio => {
      radio.addEventListener('change', () => {
        this.dispatchFlowFieldSettingsUpdate();
      });
    });

    bindRangeInput('color-randomness', 'color-randomness-value', 'color-randomness-change', v => parseInt(v), undefined);
    // Display percent sign only in label
    const colorRandomness = this.shadowRoot.getElementById('color-randomness') as HTMLInputElement;
    const colorRandomnessValue = this.shadowRoot.getElementById('color-randomness-value');
    colorRandomness?.addEventListener('input', () => {
      if (colorRandomnessValue) colorRandomnessValue.textContent = `${colorRandomness.value}%`;
    });
    bindRangeInput('stroke-randomness', 'stroke-randomness-value', 'stroke-randomness-change', v => v + '%');

    const gradientColors = this.shadowRoot.getElementById('gradient-colors') as HTMLInputElement;
    if (gradientColors) {
      gradientColors.addEventListener('change', () => {
        this.dispatchEvent(new CustomEvent('gradient-colors-toggle', {
          detail: { enabled: !!gradientColors.checked }
        }));
      });
      // Add input listener as well for better browser compatibility
      gradientColors.addEventListener('input', () => {
        this.dispatchEvent(new CustomEvent('gradient-colors-toggle', {
          detail: { enabled: !!gradientColors.checked }
        }));
      });
    }

    const gradientEndColor = this.shadowRoot.getElementById('gradient-end-color') as HTMLInputElement;
    gradientEndColor?.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent('gradient-end-color-change', {
        bubbles: true,
        composed: true,
        detail: { color: gradientEndColor.value }
      }));
    });
    gradientEndColor?.addEventListener('input', () => {
      this.dispatchEvent(new CustomEvent('gradient-end-color-change', {
        bubbles: true,
        composed: true,
        detail: { color: gradientEndColor.value }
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
    const exportSvg = this.shadowRoot.getElementById('export-svg') as HTMLAnchorElement;
    if (exportSvg) {
      const newExportSvg = exportSvg.cloneNode(true) as HTMLAnchorElement;
      exportSvg.replaceWith(newExportSvg);
      
      // Update href on mousedown/touchstart/keydown so it's ready before click
      const updateExportHref = () => {
        this.dispatchEvent(new CustomEvent('request-export-svg', {
          bubbles: true,
          composed: true
        }));
      };
      newExportSvg.addEventListener('mousedown', updateExportHref);
      newExportSvg.addEventListener('touchstart', updateExportHref);
      newExportSvg.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          updateExportHref();
        }
      });
    }
    const savePng = this.shadowRoot.getElementById('save-png') as HTMLAnchorElement;
    if (savePng) {
      const newSavePng = savePng.cloneNode(true) as HTMLAnchorElement;
      savePng.replaceWith(newSavePng);
      
      // PNG generation is async, so we handle click, prevent default, and dispatch event
      // Main.ts will generate the blob and trigger download
      newSavePng.addEventListener('click', (e) => {
        e.preventDefault();
        this.dispatchEvent(new CustomEvent('request-export-png', {
          bubbles: true,
          composed: true
        }));
      });
    }
  }

  public applyPreset(preset: string) {
    const presets = {
      small: { strokeWidth: 3, numPaths: 8, gutter: 0 },
      medium: { strokeWidth: 4, numPaths: 14, gutter: 0 },
      large: { strokeWidth: 5, numPaths: 20, gutter: 0 },
      huge: { strokeWidth: 6, numPaths: 25, gutter: 0 }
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
    const pathModeRadio = this.shadowRoot?.querySelector('input[name="path-mode"]:checked') as HTMLInputElement;

    this.dispatchEvent(new CustomEvent('generate-flow-field', {
      detail: {
        numPaths: parseInt(numPathsInput?.value || '10'),
        gutter: parseInt(gutterInput?.value || '10'),
        pathMode: pathModeRadio?.value || 'ribbon'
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
  
  // Set SVG content for export (creates blob URL)
  public setExportSvg(svgString: string) {
    if (!this.shadowRoot) return;
    const exportLink = this.shadowRoot.getElementById('export-svg') as HTMLAnchorElement | null;
    if (exportLink) {
      const blob = new Blob([svgString], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      exportLink.href = url;
      exportLink.download = 'drawing.svg';
    }
  }
  
  // Set PNG blob for export (creates blob URL)
  public setExportPng(pngBlob: Blob) {
    if (!this.shadowRoot) return;
    const exportLink = this.shadowRoot.getElementById('save-png') as HTMLAnchorElement | null;
    if (exportLink) {
      const url = URL.createObjectURL(pngBlob);
      exportLink.href = url;
      exportLink.download = 'drawing.png';
    }
  }
}

customElements.define('drawing-controls', DrawingControls);

export default DrawingControls;
